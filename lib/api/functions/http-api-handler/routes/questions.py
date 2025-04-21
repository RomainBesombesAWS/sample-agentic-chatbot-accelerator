# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from botocore.exceptions import ClientError
from genai_core.api_helper.auth import fetch_user_id

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-predefinedQuestionsRoute")
# -------------------------------------------------------------------- #

# ----------------------- Environment Variables ---------------------- #
PREDEFINED_QUESTIONS_TABLE_NAME = os.environ.get(
    "PREDEFINED_QUESTIONS_TABLE_NAME", "Table???"
)
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(PREDEFINED_QUESTIONS_TABLE_NAME)
# -------------------------------------------------------------------- #


@router.resolver(field_name="getPredefinedQuestions")
@tracer.capture_method
@fetch_user_id(router)
def get_predefined_functions(user_id: str):
    """Retrieves predefined questions.

    Args:
        user_id (str): The ID of the user whose questions are being retrieved

    Returns:
        list: A list of predefined questions.

    Raises:
        ClientError: If there is an error accessing DynamoDB. Resource not found errors
                    are logged as warnings, other errors are logged as exceptions.
    """

    def _run_scan(uid: str):
        last_evaluated_key = None
        rows = []
        while True:
            scan_params = {
                "KeyConditionExpression": "UserId = :uid",
                "ExpressionAttributeValues": {":uid": uid},
                "ProjectionExpression": "Question",
            }

            if last_evaluated_key:
                scan_params["ExclusiveStartKey"] = last_evaluated_key

            response = TABLE.query(**scan_params)

            rows.extend([item["Question"] for item in response.get("Items", [])])

            last_evaluated_key = response.get("LastEvaluatedKey")
            if not last_evaluated_key:
                break
        return rows

    try:
        questions = _run_scan("shared") + _run_scan(user_id)
    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning("No records found")
        else:
            logger.exception(error)
    logger.info(questions)

    return questions
