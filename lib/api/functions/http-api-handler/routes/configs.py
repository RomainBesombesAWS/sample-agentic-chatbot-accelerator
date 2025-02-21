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
logger = Logger(service="graphQL-configurationsRoute")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
CONFIGURATION_TABLE_NAME = os.environ.get("CONFIGURATION_TABLE_NAME", "Table???")
SESSIONS_BY_USER_ID_INDEX_NAME = os.environ.get(
    "SESSIONS_BY_USER_ID_INDEX_NAME", "????"
)
SHARED_USER_ID = os.environ.get("SHARED_USER_ID", "shared")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(CONFIGURATION_TABLE_NAME)
# -------------------------------------------------------------------- #


@router.resolver(field_name="listConfigurations")
@tracer.capture_method
@fetch_user_id(router)
def list_configurations(user_id: str):
    configurations = []

    def _run_query(user_id_value: str):
        last_evaluated_key = None
        configs = []
        while True:
            query = {
                "KeyConditionExpression": "UserId = :user_id",
                "ExpressionAttributeValues": {":user_id": user_id_value},
                "IndexName": SESSIONS_BY_USER_ID_INDEX_NAME,
            }
            if last_evaluated_key:
                query["ExclusiveStartKey"] = last_evaluated_key

            response = TABLE.query(**query)
            configs.extend(response.get("Items", []))
            last_evaluated_key = response.get("LastEvaluatedKey")
            if not last_evaluated_key:
                break
        return configs

    try:
        user_specific_configs = _run_query(user_id)
        shared_configs = _run_query(SHARED_USER_ID)
        configurations = user_specific_configs + shared_configs
    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning("No record found for user id: %s", user_id)
        else:
            logger.exception(error)

    return [
        {
            "id": cfg.get("ConfigName"),
            "isCustom": cfg.get("IsCustom"),
            "value": cfg.get("Value"),  # the content of the configuration
        }
        for cfg in configurations
    ]
