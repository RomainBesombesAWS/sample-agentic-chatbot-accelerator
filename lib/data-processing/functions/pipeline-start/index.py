# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import json
import os
import re
from pathlib import Path
from datetime import datetime, timezone

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.data_classes import (
    S3EventBridgeNotificationEvent,
    event_source,
    SQSEvent,
)
from aws_lambda_powertools.utilities.typing import LambdaContext
from aws_lambda_powertools.utilities.parser import BaseModel, event_parser
from genai_core.processing.types import (
    BEDROCK_KB_SUPPORTED_OFFICE_EXTENSIONS,
    VIDEO_EXTENSIONS,
)
from genai_core.processing.utils import generate_doc_hash

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-dataProcessing-startPipeline")
tracer = Tracer(service="Logos-dataProcessing-startPipeline")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
SFN_CLIENT = boto3.client("stepfunctions")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
STATE_MACHINE_ARN = os.environ.get("STATE_MACHINE_ARN", "my-state-machine")
PREFIX_INPUT = os.environ.get("PREFIX_INPUT", "todo")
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


class OutputModel(BaseModel):
    """Output model for the Lambda function that add a record to the data processing table.

    Attributes:
        documentId (str): Unique identifier for the document
        documentType (str): Type of document (e.g. VIDEO, PDF, TEXT etc)
        documentExtension (str): File extension of the document (e.g. .pdf, .txt)
        objectName (str): Object name, generated from object key discarding prefixes
        s3RequestTimestamp (str): Timestamp of the S3 notification event
        bucket (str): document bucket
        key (str): document key
        processedOn (str): DateTime of request processing start

    """

    documentId: str
    documentType: str
    documentExtension: str
    objectName: str
    s3RequestTimestamp: str
    bucket: str
    key: str
    processedOn: str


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


@tracer.capture_method
def extract_doc_location(record: S3EventBridgeNotificationEvent) -> OutputModel:
    """Extract document location information from an S3 event record.

    Args:
        record S3EventBridgeNotificationEvent: S3 event record information

    Returns:
        OutputModel: Dictionary containing record information
    """
    logger.info(f"Bucket that contains the document: {record.detail.bucket.name}")
    logger.info(f"Document key: {record.detail.object.key}")

    extension = Path(record.detail.object.key).suffix
    document_type = DOCUMENT_TYPE_MAPPING.get(extension, "UNKNOWN")
    logger.info(f"Document type is {document_type}")
    document_id = generate_doc_hash(
        record.detail.object.key, len(PREFIX_INPUT.split("/"))
    )
    logger.info(f"Document ID is {document_id}")
    object_name = extract_object_name(record.detail.object.key, PREFIX_INPUT)
    logger.info(f"Object name is {object_name}")

    return OutputModel(
        documentId=document_id,
        documentType=document_type,
        documentExtension=extension,
        objectName=object_name,
        s3RequestTimestamp=record.time,
        key=record.detail.object.key,
        bucket=record.detail.bucket.name,
        processedOn=str(datetime.now(timezone.utc)),
    )


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
@event_source(data_class=SQSEvent)
def handler(event: SQSEvent, _: LambdaContext):
    """Process S3 events and start step function executions for document processing.

    Args:
        event (S3Event): The S3 event containing records of uploaded files
        _ (LambdaContext): Lambda context object (unused)

    Returns:
        Dict[str, Any]: Response object containing:
            - statusCode (int): HTTP status code (200)
            - headers (Dict): Response headers with Content-Type
            - body (str): Message indicating number of documents processed
    """
    messages = event.raw_event["Records"]
    logger.info(f"Messages received: {len(messages)}")

    message_bodies = [json.loads(message["body"]) for message in messages]
    documents = [
        extract_doc_location(record=S3EventBridgeNotificationEvent(record))
        for record in message_bodies
    ]
    documents = [
        doc for doc in documents if doc.key[-1] != "/"
    ]  # filter out folders objects

    logger.info(f"document_locations: {documents}")

    if documents:
        logger.info(
            f"Starting step function for a batch of {len(documents)} documents."
        )

        SFN_CLIENT.start_execution(
            stateMachineArn=STATE_MACHINE_ARN,
            input=json.dumps([d.__dict__ for d in documents]),
        )

        body_returned = f"Number of documents started: {len(documents)}"
    else:
        logger.info("No document detected")
        body_returned = "No document detected"

    return {
        "statusCode": 200,
        "headers": {"Content-Type": "text/plain"},
        "body": body_returned,
    }
