# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import json
import os

import boto3
from botocore.exceptions import ClientError
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.data_classes import (
    event_source,
    SQSEvent,
)
from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-knowledgeBase-sync")
tracer = Tracer(service="Logos-knowledgeBase-sync")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
KNOWLEDGEBASE_TABLE_NAME = os.environ.get("KNOWLEDGEBASE_TABLE_NAME", "Table???")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
bedrock_agent = boto3.client("bedrock-agent")
dynamodb = boto3.resource("dynamodb")
KNOWLEDGEBASE_TABLE = dynamodb.Table(KNOWLEDGEBASE_TABLE_NAME)
# -------------------------------------------------------------------- #


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
@event_source(data_class=SQSEvent)
def handler(event: SQSEvent, _: LambdaContext):
    """Process S3 events and start step function executions for document processing.

    Args:
        event (S3Event): The S3 event containing records of uploaded files
        _ (LambdaContext): Lambda context object (unused)

    Returns:
        Dict[str, Any]: BatchItemFailures for failed message processing
    """
    messages = event.raw_event["Records"]
    logger.info(f"Messages received: {len(messages)}")

    # Track failed message IDs
    failed_message_ids = []
    processed_count = 0

    for message in messages:
        try:
            document = json.loads(message["body"])

            # Skip folder objects
            if document["key"][-1] == "/":
                continue

            # check if request is not expired
            try:
                KNOWLEDGEBASE_TABLE.update_item(
                    Key={
                        "KnowledgeBaseId": document["knowledgeBaseId"],
                        "DataSourceId": document["dataSourceId"],
                    },
                    UpdateExpression="SET S3RequestTimestamp = :s3RequestTimestampValue",
                    ExpressionAttributeValues={  # Fixed: was ExpressionAttributeNames
                        ":s3RequestTimestampValue": document["s3RequestTimestamp"]
                    },
                    ConditionExpression="(attribute_not_exists(S3RequestTimestamp) OR  S3RequestTimestamp <= :s3RequestTimestampValue)",
                )
            except ClientError as e:
                if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
                    logger.info(f"Expired request for document: {document['key']}")
                    continue
                else:
                    logger.error(
                        f"DynamoDB error for message {message['messageId']}: {str(e)}"
                    )
                    failed_message_ids.append(message["messageId"])
                    continue

            try:
                # Start the ingestion job
                response = bedrock_agent.start_ingestion_job(
                    knowledgeBaseId=document["knowledgeBaseId"],
                    dataSourceId=document["dataSourceId"],
                )

                ingestion_job_id = response["ingestionJob"]["ingestionJobId"]
                logger.info(f"Ingestion job started. Job ID: {ingestion_job_id}")
                processed_count += 1

            except Exception as e:
                logger.error(
                    f"Failed to start ingestion job for"
                    f" message {message['messageId']}: {str(e)}"
                )
                failed_message_ids.append(message["messageId"])

        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse message {message['messageId']}: {str(e)}")
            failed_message_ids.append(message["messageId"])
        except Exception as e:
            logger.error(
                f"Unexpected error processing message {message['messageId']}: {str(e)}"
            )
            failed_message_ids.append(message["messageId"])

    logger.info(f"Successfully processed {processed_count} messages")
    logger.info(f"Failed to process {len(failed_message_ids)} messages")

    # Return failed message IDs to SQS for retry
    return {
        "batchItemFailures": [
            {"itemIdentifier": message_id} for message_id in failed_message_ids
        ]
    }
