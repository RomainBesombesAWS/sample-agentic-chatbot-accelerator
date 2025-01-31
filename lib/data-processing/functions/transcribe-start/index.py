# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import datetime
import os
import re

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.batch import (
    BatchProcessor,
    EventType,
    process_partial_response,
)
from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
from aws_lambda_powertools.utilities.parser import BaseModel, parse
from aws_lambda_powertools.utilities.typing import LambdaContext
from botocore.exceptions import ClientError
from genai_core.data.dynamo import DocumentStore
from genai_core.exceptions import StartTranscribeJobError
from genai_core.processing.types import DocumentProcessingState, TextExtractionState

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-dataProcessing-startTranscribe")
tracer = Tracer(service="Logos-dataProcessing-startTranscribe")
processor = BatchProcessor(event_type=EventType.SQS)
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
STACK_NAME = os.environ.get("STACK_NAME", "logos")
IN_PREFIX = os.environ.get("IN_PREFIX", "todo")
OUT_PREFIX = os.environ.get("OUT_PREFIX", "todo")
LANGUAGE_CODE = os.environ.get("LANGUAGE_CODE", "auto")
TABLE_NAME = os.environ.get("TABLE_NAME", "todo")
# ------------------------------------------------------------------------ #

# --------------------------- AWS CLIENTS ---------------------------- #
TRANSCRIBE_CLIENT = boto3.client("transcribe")
# -------------------------------------------------------------------- #


class InputModel(BaseModel):
    documentId: str


@tracer.capture_method
def generate_job_name(document_id: str) -> str:
    """
    Generate a unique job name for AWS Transcribe jobs.

    Args:
        document_id (str): Unique identifier for the document being processed

    Returns:
        str: A job name string in the format "{STACK_NAME}-{document_id}-{timestamp}"
             with any invalid characters replaced by hyphens. The job name only contains
             alphanumeric characters, periods, underscores and hyphens.
    """
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d-%H-%M-%S-%f")
    job_name = f"{STACK_NAME}-{document_id}-{now}"
    return re.sub(r"[^0-9a-zA-Z._-]+", "-", job_name)


@tracer.capture_method
def start_job(bucket_name: str, object_key: str, document_id: str) -> str:
    """Start an AWS Transcribe job for audio to text processing.

    Args:
        bucket_name (str): Name of the S3 bucket containing the audio file
        object_key (str): S3 key path to the audio file
        document_id (str): Unique identifier for the document being processed

    Returns:
        str: The transcription job ID (same as the job name)

    Raises:
        StartTranscribeJob: If there is an error starting the transcription job
    """
    job_name = generate_job_name(document_id)
    logger.info(job_name)

    out_key = f"{OUT_PREFIX}/json/{document_id}/{document_id}.json"
    job_args = {
        "TranscriptionJobName": job_name,
        "Media": {"MediaFileUri": f"s3://{bucket_name}/{object_key}"},
        "OutputBucketName": bucket_name,
        "OutputKey": out_key,
        "Tags": [
            {
                "Key": "origin",
                "Value": STACK_NAME,
            },
            {
                "Key": "documentId",
                "Value": document_id,
            },
        ],
    }
    if LANGUAGE_CODE == "auto":
        job_args["IdentifyLanguage"] = True
    else:
        job_args["LanguageCode"] = LANGUAGE_CODE
    logger.info(
        f"Amazon Transcribe results to be save at: s3://{bucket_name}/{out_key}"
    )

    try:
        response = TRANSCRIBE_CLIENT.start_transcription_job(**job_args)
    # amazonq-ignore-next-line
    except ClientError as err:
        raise StartTranscribeJobError from err

    job_id = response["TranscriptionJob"]["TranscriptionJobName"]
    logger.info(f"Transcribe job id: {job_id}")
    return job_id


@tracer.capture_method
def process_request(doc_store: DocumentStore, document_id: str) -> None:
    """
    Start an Amazon Transcribe job based on data associated with the document in DynamoDB and update its execution state.

    Args:
        doc_store (DocumentStore): Document store instance for accessing document metadata
        document_id (str): Unique identifier of the document to process

    """
    doc_store.update_field(
        document_id,
        "textExtractionStatus",
        TextExtractionState.SUBMITTED.value,
    )
    preprocessing_metadata = doc_store.get_document(document_id)
    input_key = f"{IN_PREFIX}/{preprocessing_metadata['objectName']}"
    job_id = start_job(preprocessing_metadata["bucketName"], input_key, document_id)

    logger.info("Job started")
    logger.info("Updating preprocessing metadata")
    doc_store.update_field(
        document_id, field_name="transcribeJobName", field_value=job_id
    )
    doc_store.update_doc_status(document_id, status=DocumentProcessingState.IN_PROGRESS)
    doc_store.update_field(
        document_id,
        "textExtractionStatus",
        TextExtractionState.IN_PROGRESS.value,
    )
    logger.info("Preprocessing metadata updated")


@tracer.capture_method
def record_handler(record: SQSRecord) -> None:
    """
    Process an SQS record by parsing the payload and initiating document transcription.

    Args:
        record (SQSRecord): SQS message record containing document metadata

    Returns:
        None
    """
    payload = parse(record.json_body, InputModel)
    logger.info(payload)
    document_store = DocumentStore(TABLE_NAME, logger)
    process_request(document_store, payload.DocumentId)
    # TODO remind to parametrize the SQS to delay intra-batch execution. Example:
    #   lambda.addEventSource(new SqsEventSource(queue, {
    #       batchSize: 1,
    #       maxBatchingWindow: Duration.seconds(1)
    #   }));


@logger.inject_lambda_context
@tracer.capture_lambda_handler
def handler(event, context: LambdaContext) -> None:
    """Lambda handler for processing SQS messages."""
    return process_partial_response(
        event=event,
        record_handler=record_handler,
        processor=processor,
        context=context,
    )
