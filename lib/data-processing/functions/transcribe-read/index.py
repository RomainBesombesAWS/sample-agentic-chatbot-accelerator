# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import datetime
import json
import os
import re
from dataclasses import dataclass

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
from genai_core.exceptions import TranscribeJobFailed
from genai_core.processing.types import DocumentProcessingState, TextExtractionState

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-dataProcessing-readTranscribe")
tracer = Tracer(service="Logos-dataProcessing-readTranscribe")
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
S3_CLIENT = boto3.client("s3")
# -------------------------------------------------------------------- #


@dataclass
class TranscribeJobResult:
    """
    Data class representing the result of an AWS Transcribe job.

    Attributes:
        document_id (str): Unique identifier for the document being transcribed
        transcript (str): The transcribed text content from the audio file
        s3_bucket (str): Name of the S3 bucket containing the transcription results
        s3_key (str): S3 key/path to the transcription results file
    """

    document_id: str
    transcript: str
    s3_bucket: str
    s3_key: str


class TranscribeResponse(BaseModel):
    """
    Model representing a response from AWS Transcribe service.

    Attributes:
        TranscriptionJobName (str): The name of the transcription job
        TranscriptionJobStatus (str): The status of the transcription job (e.g. COMPLETED, FAILED)
    """

    TranscriptionJobName: str
    TranscriptionJobStatus: str


class InputModel(BaseModel):
    """
    Model representing the input event structure for the Lambda function.

    Attributes:
        detail (TranscribeResponse): Contains details about the transcription job status and name
    """

    detail: TranscribeResponse


@tracer.capture_method
def get_transcribe_job_results(job_name: str) -> TranscribeJobResult:
    """
    Retrieves and processes the results of an AWS Transcribe job.

    Args:
        job_name (str): The name of the transcription job to retrieve results for

    Returns:
        TranscribeJobResult: Object containing the document ID, transcript text, and S3 location info

    Raises:
        TranscribeJobFailed: If there are any errors retrieving or processing the transcription results
        ValueError: If the transcribe job tags don't match expected format
        ClientError: If there are AWS API errors
        KeyError: If required fields are missing from the response
    """
    try:
        response = TRANSCRIBE_CLIENT.get_transcription_job(
            TranscriptionJobName=job_name
        )
        origin = None
        document_id = None
        for tag in response["TranscriptionJob"]["Tags"]:
            if tag["Key"] == "origin":
                origin = tag["Value"]
            if tag["Key"] == "documentId":
                document_id = tag["Value"]

        if origin != STACK_NAME:
            raise ValueError(
                f"Transcribe Job {job_name} does not have the expected format"
            )
        if not origin or not document_id:
            raise ValueError(
                f"Transcribe Job {job_name} does not have the expected format"
            )
        transcript_file_url = response["TranscriptionJob"]["Transcript"][
            "TranscriptFileUri"
        ]
        path = transcript_file_url.split(".amazonaws.com/")[-1]
        transcript_file_bucket = path.split("/")[0]
        transcript_file_key = "/".join(path.split("/")[1:])
        transcript_file_content = json.loads(
            S3_CLIENT.get_object(Bucket=transcript_file_bucket, Key=transcript_file_key)
            .get("Body")
            .read()
            .decode("utf-8")
        )
        transcript_str = transcript_file_content["results"]["transcripts"][0][
            "transcript"
        ]

    except (ClientError, KeyError, ValueError) as err:
        logger.exception(err)
        raise TranscribeJobFailed from err

    return TranscribeJobResult(
        document_id, transcript_str, transcript_file_bucket, transcript_file_key
    )


@tracer.capture_method
def save_results(doc_store: DocumentStore, result: TranscribeJobResult) -> None:
    """
    Saves the transcription results to S3 and updates the document status.

    This function performs the following:
    1. Copies the JSON transcription results to the output S3 location
    2. Saves the transcript text as a separate TXT file
    3. Updates the document status to indicate successful text extraction

    Args:
        doc_store (DocumentStore): Document store instance for metadata operations
        result (TranscribeJobResult): Object containing transcription results and metadata

    Raises:
        TranscribeJobFailed: If there are any errors saving results to S3 or updating status
    """
    logger.info(f"Transcribe results retrieved for {result.document_id}")

    try:
        document_metadata = doc_store.get_document(result.document_id)
        bucket_name = document_metadata["bucketName"]

        S3_CLIENT.copy_object(
            Bucket=bucket_name,
            Key=f"{OUT_PREFIX}/json/{result.document_id}/{result.document_id}.json",
            CopySource={
                "Bucket": result.s3_bucket,
                "Key": result.s3_key,
            },
            ContentType="application/json",
        )
        transcript_txt_key = (
            f"{OUT_PREFIX}/txt/{result.document_id}/{result.document_id}.txt"
        )
        S3_CLIENT.put_object(
            Body=result.transcript,
            Bucket=bucket_name,
            Key=transcript_txt_key,
            ContentType="text/plain",
        )
        logger.info(f"Transcription results saved under {OUT_PREFIX} prefix")
        doc_store.update_field(
            result.document_id,
            field_name="TextExtractionStatus",
            field_value=TextExtractionState.SUCCEEDED.value,
        )
    except ClientError as err:
        logger.exception(err)
        raise TranscribeJobFailed from err


@tracer.capture_method
def record_handler(record: SQSRecord) -> None:
    """
    Handles processing of individual SQS records containing transcription job results.

    This function:
    1. Parses the SQS record into an InputModel
    2. Retrieves the transcription job results
    3. Updates document status based on transcription success/failure
    4. Saves transcription results if job completed successfully

    Args:
        record (SQSRecord): SQS message record containing transcription job details

    Raises:
        TranscribeJobFailed: If there are errors retrieving or processing transcription results
        ClientError: If there are AWS API errors
    """
    payload: InputModel = parse(record.json_body, InputModel)

    logger.info(payload)
    result = get_transcribe_job_results(payload.detail.TranscriptionJobName)
    doc_store = DocumentStore(TABLE_NAME, logger)

    if payload.detail.TranscriptionJobStatus == "COMPLETED":
        if result.transcript:
            save_results(doc_store, result)
        else:
            logger.error("Transcript not found")
            doc_store.update_doc_status(
                result.document_id, DocumentProcessingState.FAILED
            )
            doc_store.update_field(
                result.document_id,
                "TextExtractionStatus",
                TextExtractionState.FAILED.value,
            )
    else:
        logger.error("Transcribe job failed")
        doc_store.update_doc_status(result.document_id, DocumentProcessingState.FAILED)
        doc_store.update_field(
            result.document_id,
            "TextExtractionStatus",
            TextExtractionState.FAILED.value,
        )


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
