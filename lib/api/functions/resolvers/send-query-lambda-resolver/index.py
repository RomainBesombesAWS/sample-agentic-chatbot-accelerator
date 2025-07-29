# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------

import json
import os
from datetime import datetime, timezone

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.logging import correlation_paths
from aws_lambda_powertools.utilities.typing import LambdaContext

tracer = Tracer()
logger = Logger(log_uncaught_exceptions=True)

sns = boto3.client("sns")
TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")


@tracer.capture_lambda_handler
@logger.inject_lambda_context(
    log_event=False, correlation_id_path=correlation_paths.APPSYNC_RESOLVER
)
def handler(event, _: LambdaContext):
    logger.info(
        "Incoming request for " + event["info"]["fieldName"],
        arguments=event["arguments"],
        identify=event["identity"],
    )
    request = json.loads(event["arguments"]["data"])
    message = {
        "action": request["action"],
        "direction": "IN",
        "timestamp": str(int(round(datetime.now(timezone.utc).timestamp()))),
        "userId": event["identity"]["sub"],
        "data": request.get("data", {}),
        "framework": request.get("framework", "BEDROCK_MANAGED"),
    }

    try:
        response = sns.publish(TopicArn=TOPIC_ARN, Message=json.dumps(message))
        return response
    except Exception as e:
        # Do not return an unknown exception to the end user.
        logger.exception(e)
        raise RuntimeError("Something went wrong")
