# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import json
import os
import urllib
import uuid
from itertools import chain
from typing import Any, Dict

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.data_classes import S3Event, event_source
from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-dataProcessing-startPipeline")
tracer = Tracer(service="Logos-dataProcessing-startPipeline")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
SFN_CLIENT = boto3.client("stepfunctions")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
STATE_MACHINE_ARN = os.environ.get("STATE_MACHINE_ARN", "my-state-machine")
# ------------------------------------------------------------------------ #


@tracer.capture_method
def extract_doc_location(record: Dict[str, Any]) -> Dict[str, str]:
    """Extract document location information from an S3 event record.

    Args:
        record (Dict[str, Any]): S3 event record containing object and bucket information

    Returns:
        Dict[str, str]: Dictionary containing:
            - Key: URL decoded S3 object key
            - Bucket: S3 bucket name
            - EventSource: Source of the event (defaults to 'aws:sqs')
    """
    return {
        "Key": urllib.parse.unquote_plus(
            record["s3"]["object"]["key"], encoding="utf-8", errors="replace"
        ),
        "Bucket": record["s3"]["bucket"]["name"],
        "EventSource": record.get("eventSource", "aws:sqs"),
    }


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
@event_source(data_class=S3Event)
def handler(event: S3Event, _: LambdaContext):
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
    execution_id = str(uuid.uuid1())
    messages = event.raw_event["Records"]
    logger.info(f"Messages received: {len(messages)}")

    message_bodies = [json.loads(message["body"]) for message in messages]
    file_records_blocks = [
        message_body["Records"]
        for message_body in message_bodies
        if "Records" in message_body
    ]
    document_locations = [
        extract_doc_location(record=record)
        for record in chain.from_iterable(file_records_blocks)
    ]
    document_locations = [
        doc for doc in document_locations if doc["Key"][-1] != "/"
    ]  # filter out folders objects

    logger.info(f"document_locations: {document_locations}")

    if document_locations:
        logger.info(
            f"Starting step function for a batch of {len(document_locations)} documents."
        )

        SFN_CLIENT.start_execution(
            stateMachineArn=STATE_MACHINE_ARN,
            name=execution_id,
            input=json.dumps(document_locations),
        )

        body_returned = f"Number of documents started: {len(document_locations)}"
    else:
        logger.info("No document detected")
        body_returned = "No document detected"

    return {
        "statusCode": 200,
        "headers": {"Content-Type": "text/plain"},
        "body": body_returned,
    }
