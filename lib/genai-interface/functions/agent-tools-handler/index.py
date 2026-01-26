# -----------------------------------------------------------------------
# Copyright 2026 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
"""
Lambda handler for processing agent tools messages from SNS topic.
This is a placeholder implementation that logs the message content.
"""
from __future__ import annotations

import json
from typing import TYPE_CHECKING

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.data_classes import SNSEvent, event_source

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.data_classes.sns_event import SNSEventRecord
    from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="logos-agentToolsHandler")
tracer = Tracer(service="logos-agentToolsHandler")
# ------------------------------------------------------------------- #


@tracer.capture_method
def process_record(record: SNSEventRecord) -> None:
    """Process a single SNS record and log its content.

    Args:
        record (SNSEventRecord): SNS event record containing message data
    """
    message_id = record.sns.message_id
    subject = record.sns.subject or "No subject"
    message_body = record.sns.message

    logger.info(
        "Processing SNS message",
        extra={
            "message_id": message_id,
            "subject": subject,
        },
    )

    # Try to parse message as JSON for better logging
    try:
        parsed_message = json.loads(message_body)
        logger.info(
            "Agent tools message content",
            extra={"message_content": parsed_message},
        )
    except json.JSONDecodeError:
        logger.info(
            "Agent tools message content (raw)",
            extra={"message_content": message_body},
        )


@event_source(data_class=SNSEvent)
@tracer.capture_lambda_handler
def handler(event: SNSEvent, _: LambdaContext) -> dict:
    """Lambda handler for processing SNS events from agent tools topic.

    Args:
        event (SNSEvent): SNS event containing agent tools action records
        _ (LambdaContext): Lambda context (unused)

    Returns:
        dict: Response with status code and number of processed records
    """
    logger.info("Received agent tools event")
    record_counter = 0

    for record in event.records:
        try:
            process_record(record)
            record_counter += 1
        except Exception as err:
            logger.exception(
                "Failed to process record",
                extra={"error": str(err)},
            )

    logger.info(f"Processed {record_counter} SNS records")
    return {"status": 200, "body": {"numberRecords": record_counter}}
