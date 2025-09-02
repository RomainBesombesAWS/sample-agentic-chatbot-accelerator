# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import json
import os
from typing import Mapping

import boto3
import pydantic
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.graphql_appsync.router import Router
from botocore.exceptions import ClientError
from genai_core.api_helper.auth import fetch_user_id
from genai_core.api_helper.types import ExecutionMode, StatusResponse
from genai_core.aws_strands.types import RunAgentConfiguration
from genai_core.bedrock.types import (
    AgentInferenceConfiguration,
    KnowledgeBaseInferenceConfiguration,
)

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-configurationsRoute")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
CONFIGURATION_TABLE_NAME = os.environ.get("CONFIGURATION_TABLE_NAME", "Table???")
FAVORITE_CONFIGURATION_TABLE_NAME = os.environ.get(
    "FAVORITE_CONFIGURATION_TABLE_NAME", "FavoriteTable???"
)
SESSIONS_BY_USER_ID_INDEX_NAME = os.environ.get(
    "SESSIONS_BY_USER_ID_INDEX_NAME", "????"
)
SHARED_USER_ID = os.environ.get("SHARED_USER_ID", "shared")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(CONFIGURATION_TABLE_NAME)  # type: ignore
FAVORITE_TABLE = dynamodb.Table(FAVORITE_CONFIGURATION_TABLE_NAME)  # type: ignore
# -------------------------------------------------------------------- #


@router.resolver(field_name="listConfigurations")
@tracer.capture_method
@fetch_user_id(router)
def list_configurations(user_id: str):
    """Retrieves configurations for a given user ID and shared configurations.

    Args:
        user_id (str): The ID of the user whose configurations are being retrieved

    Returns:
        list: A list of dictionaries containing configuration details with the following keys:
            - id (str): The name/identifier of the configuration
            - isCustom (bool): Whether the configuration is custom
            - value (str): The actual configuration value/content

    Raises:
        ClientError: If there is an error accessing DynamoDB. Resource not found errors
                    are logged as warnings, other errors are logged as exceptions.
    """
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
    logger.info(configurations)

    # TODO - get the favorite configuration name
    # TODO - modify the list comprehension to include a flag on favorite configuration
    favorite_config_name = None
    try:
        favorite_response = FAVORITE_TABLE.get_item(Key={"UserId": user_id})
        if "Item" in favorite_response:
            favorite_config_name = favorite_response["Item"].get("FavoriteCfg")
    except ClientError as error:
        logger.warning(
            f"Could not retrieve favorite configuration for user {user_id}: {error}"
        )

    return [
        {
            "id": cfg.get("ConfigName"),
            "isCustom": cfg.get("IsCustom"),
            "value": cfg.get("Value"),  # the content of the configuration
            "executionMode": cfg.get(
                "ExecutionMode", ExecutionMode.BEDROCK_KB.value
            ),  # TODO check if it really makes sense to default to BEDROCK_KB
            "isFavorite": cfg.get("ConfigName") == favorite_config_name,
        }
        for cfg in configurations
    ]


@router.resolver(field_name="deleteConfiguration")
@tracer.capture_method
@fetch_user_id(router)
def delete_configuration(user_id: str, configName: str) -> Mapping:
    """Deletes a configuration for a given user ID and configuration name.

    Args:
        user_id (str): The ID of the user whose configuration is being deleted
        configName (str): The name/identifier of the configuration to delete

    Returns:
        Mapping: A dictionary containing:
            - id (str): The name of the configuration that was attempted to be deleted
            - deleted (bool): Whether the deletion was successful

    Raises:
        ClientError: If there is an error accessing DynamoDB. Resource not found errors
                    are logged as warnings, other errors are logged as exceptions.
    """
    try:
        logger.info(CONFIGURATION_TABLE_NAME)

        TABLE.delete_item(Key={"ConfigName": configName, "UserId": user_id})
    except ClientError as error:
        if error.response["Error"]["Code"] == "ResourceNotFoundException":
            logger.warning(
                f"No configuration found name {configName} for user {user_id}"
            )
        else:
            logger.exception(error)

        return {"id": configName, "deleted": False}

    try:
        favorite_response = FAVORITE_TABLE.get_item(Key={"UserId": user_id})
        if (
            "Item" in favorite_response
            and favorite_response["Item"].get("FavoriteCfg") == configName
        ):
            FAVORITE_TABLE.delete_item(Key={"UserId": user_id})
            logger.info(
                f"The configuration to be deleted is the user {user_id}'s favorite. Removed it from the FavoriteConfiguration table too."
            )
    except ClientError as error:
        logger.warning(
            f"Could not check/delete favorite configuration for user {user_id}: {error}"
        )

    return {"id": configName, "deleted": True}


@router.resolver(field_name="createConfiguration")
@tracer.capture_method
@fetch_user_id(router)
def create_configuration(
    user_id: str, configName: str, configValue: str, executionMode: str
) -> Mapping:
    """Creates a new configuration for a given user.

    This function validates the configuration JSON, checks for naming conflicts with shared
    configurations, and stores the configuration in DynamoDB. The configuration can be either
    an agent configuration or a knowledge base configuration based on the isAgenticMode flag.

    Args:
        user_id (str): The ID of the user creating the configuration
        configName (str): The name/identifier for the new configuration. Must not conflict
            with any existing shared configuration names.
        configValue (str): JSON string containing the configuration value/content. Must be
            valid JSON and match either AgentInferenceConfiguration or
            KnowledgeBaseInferenceConfiguration schema.
        isAgenticMode (bool): Flag indicating if this is an agent configuration (True) or
            knowledge base configuration (False)

    Returns:
        Mapping: A dictionary containing:
            - id (str): The name of the configuration that was created
            - status (str): The status of the operation:
                - SUCCESSFUL: Configuration created successfully
                - INVALID_CONFIG: Configuration JSON is invalid or does not match schema
                - INVALID_NAME: Configuration name conflicts with existing config
                - UNKNOWN_ERROR: Error occurred while accessing DynamoDB

    Raises:
        ClientError: If there is an error accessing DynamoDB, logged as exception
        json.JSONDecodeError: If config_value is not valid JSON, logged as error
        pydantic.ValidationError: If config_value does not match required schema, logged as error
    """
    response = {
        "id": configName,
        "status": StatusResponse.UNKNOWN_ERROR.value,
    }
    try:
        parsed_execution_mode = ExecutionMode(executionMode)
    except ValueError:
        logger.error(f"Failed to parse execution mode: {executionMode}")
        return response

    try:
        loaded_cfg = json.loads(configValue)
        if parsed_execution_mode == ExecutionMode.BEDROCK_AGENT:
            AgentInferenceConfiguration(**loaded_cfg)
            logger.info(
                "The agent configuration is valid because it was successfully parsed"
            )
        elif parsed_execution_mode == ExecutionMode.BEDROCK_KB:
            KnowledgeBaseInferenceConfiguration(**loaded_cfg)
            logger.info(
                "The knowledge base configuration is valid because it was successfully parsed"
            )
        elif parsed_execution_mode == ExecutionMode.STRANDS_AGENT:
            RunAgentConfiguration(**loaded_cfg)
            logger.info("The strands agent configuration is valid")
        else:
            logger.error(f"The execution mode [{parsed_execution_mode}] is not valid")
            response["status"] = StatusResponse.INVALID_CONFIG.value
            return response
    except (json.JSONDecodeError, pydantic.ValidationError):
        logger.error("Invalid configuration")
        response["status"] = StatusResponse.INVALID_CONFIG.value
        return response

    try:
        shared_check_response = TABLE.get_item(
            Key={"ConfigName": configName, "UserId": "shared"}
        )
        custom_check_response = TABLE.get_item(
            Key={"ConfigName": configName, "UserId": user_id}
        )

        if ("Item" in shared_check_response) or ("Item" in custom_check_response):
            logger.warning(f"Configuration name '{configName}' already exists.")
            response["status"] = StatusResponse.INVALID_NAME.value
            return response

        TABLE.put_item(
            Item={
                "ConfigName": configName,
                "UserId": user_id,
                "Value": configValue,
                "IsCustom": True,
                "ExecutionMode": executionMode,
            },
        )
        logger.info(f"Created new config {configName} for user {user_id}")
    except ClientError as error:
        logger.exception(error)
    response["status"] = StatusResponse.SUCCESSFUL.value
    return response


@router.resolver(field_name="shareConfiguration")
@tracer.capture_method
@fetch_user_id(router)
def share_configuration(user_id: str, configName: str) -> Mapping:
    """Updates an inference configuration to mark it as shared (non-custom) so that it becomes visible to other users.

    Args:
        user_id (str): The ID of the user who owns the configuration
        configName (str): The name/identifier of the configuration to be shared

    Returns:
        Mapping: A dictionary containing:
            - id (str): The name of the configuration that was shared
            - status (str): The status of the operation:
                - SUCCESSFUL: Configuration shared successfully
                - SERVICE_ERROR: Error occurred while updating DynamoDB

    Raises:
        ClientError: If there is an error accessing DynamoDB, logged as error
    """
    logger.info(
        f"User {user_id} is about to share the configuration {configName} with the other users"
    )

    try:
        # Get the original item
        response = TABLE.get_item(Key={"ConfigName": configName, "UserId": user_id})
        item = response.get("Item")

        if not item:
            logger.warning(
                f"No configuration found with name {configName} for user {user_id}"
            )
            return {"id": configName, "status": StatusResponse.SERVICE_ERROR.value}

        # Create a new item with shared user ID
        item["UserId"] = SHARED_USER_ID
        item["IsCustom"] = False
        TABLE.put_item(Item=item)

        # Delete the original item
        TABLE.delete_item(Key={"ConfigName": configName, "UserId": user_id})
    except ClientError as err:
        logger.error(f"Configuration share failed: {err}")
        logger.exception(err)
        return {"id": configName, "status": StatusResponse.SERVICE_ERROR.value}

    return {"id": configName, "status": StatusResponse.SUCCESSFUL.value}
