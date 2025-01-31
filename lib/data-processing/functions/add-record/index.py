# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import os
import re
from pathlib import Path

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.parser import BaseModel, event_parser
from genai_core.data.dynamo import DocumentStore
from genai_core.exceptions import LogosException
from genai_core.processing.types import (
    BEDROCK_KB_SUPPORTED_OFFICE_EXTENSIONS,
    VIDEO_EXTENSIONS,
    ProcessingStates,
    TextExtractionStates,
)
from genai_core.processing.utils import generate_doc_hash

# ------------------------- Environment Variables ------------------------ #
PREFIX = os.environ.get("PREFIX", "todo")
TABLE_NAME = os.environ.get("TABLE_NAME", "todo")
INDEX_COL = os.environ.get("INDEX_COL", "todo")
# ------------------------------------------------------------------------ #

# ------------------------- Global Variables ------------------------ #
DOCUMENT_TYPE_MAPPING = {
    **{ext: "VIDEO" for ext in VIDEO_EXTENSIONS},
    **{ext: "KB_OFFICE" for ext in BEDROCK_KB_SUPPORTED_OFFICE_EXTENSIONS},
    ".txt": "TEXT",
    ".md": "MARKDOWN",
    ".html": "HTML",
    ".csv": "CSV",
    ".pdf": "PDF",
}
# -------------------------------------------------------------------- #

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-dataProcessing-addRecord")
tracer = Tracer(service="Logos-dataProcessing-addRecord")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
S3_CLIENT = boto3.client("s3")
# -------------------------------------------------------------------- #


class InputModel(BaseModel):
    """Input model for the Lambda function that add a record to the data processing table.

    Attributes:
        Bucket (str): Name of the S3 bucket containing the document
        Key (str): Object key/path of the document in the S3 bucket
        ExecutionId (str): Unique identifier for the Step Function execution
    """

    bucket: str
    key: str
    executionId: str


class OutputModel(BaseModel):
    """Output model for the Lambda function that add a record to the data processing table.

    Attributes:
        documentId (str): Unique identifier for the document
        documentType (str): Type of document (e.g. VIDEO, PDF, TEXT etc)
        documentExtension (str): File extension of the document (e.g. .pdf, .txt)
    """

    documentId: str
    documentType: str
    documentExtension: str


@tracer.capture_method
def extract_object_name(object_key, prefix):
    pattern = f"^{re.escape(prefix)}/(.+)$"
    match = re.search(pattern, object_key)
    if match:
        return match.group(1)
    else:
        raise AssertionError(
            f"Object key '{object_key}' should match expected pattern with prefix '{prefix}' by state machine design"
        )


@event_parser(model=InputModel)
@tracer.capture_lambda_handler
def handler(event: InputModel, _):
    """Lambda function handler that processes document records and adds them to DynamoDB.

    This function:
    1. Extracts document metadata from the S3 event
    2. Determines document type based on file extension
    3. Generates a unique document ID
    4. Creates a new record in DynamoDB with document details
    5. Updates document type and extension fields
    6. Initializes text extraction status if not present

    Args:
        event (InputModel): Event containing bucket, key and execution ID
        _ : Unused context parameter

    Returns:
        dict: Response containing status code and document details including:\n
            - documentId: Unique identifier for the document
            - documentType: Type of document based on extension
            - documentExtension: File extension of the document
    """
    logger.info(f"Bucket that contains the document: {event.bucket}")
    logger.info("Document key: {event.Key}")
    logger.info("Step function execution ID: {event.ExecutionId}")

    extension = Path(event.key).suffix
    document_type = DOCUMENT_TYPE_MAPPING.get(extension, "UNKNOWN")
    logger.info(f"Document type is {document_type}")
    document_id = generate_doc_hash(event.key, len(PREFIX.split("/")))
    logger.info(f"Document ID is {document_id}")
    object_name = extract_object_name(event.key, PREFIX)
    logger.info(f"Object name is {object_name}")

    logger.info(f"Connecting document store to table {TABLE_NAME}")
    doc_store = DocumentStore(TABLE_NAME, logger=logger)
    try:
        new_record = doc_store.create_document(
            document_id=document_id,
            exec_id=event.executionId,
            bucket_name=event.bucket,
            object_name=object_name,
            status=ProcessingStates.SUBMITTED.value,
        )
        if new_record:
            doc_store.update_field(
                document_id=document_id,
                field_name="documentType",
                field_value=document_type,
            )
            doc_store.update_field(
                document_id=document_id,
                field_name="extension",
                field_value=extension,
            )
            logger.info(f"Added new record to the table {TABLE_NAME}")

        doc = doc_store.get_document(document_id)

        if "textExtractionStatus" not in doc:
            doc_store.update_field(
                document_id,
                "textExtractionStatus",
                TextExtractionStates.NOT_STARTED.value,
            )
            logger.info(
                f"Updated execution stage of {document_id} to {TextExtractionStates.NOT_STARTED.value}"
            )
    except LogosException as err:
        logger.exception(err)
        return {"statusCode": 400, "body": str(err)}

    response_body = OutputModel(
        documentId=document_id, documentType=document_type, documentExtension=extension
    )
    return {
        "statusCode": 200,
        "body": response_body.model_dump(),
    }
