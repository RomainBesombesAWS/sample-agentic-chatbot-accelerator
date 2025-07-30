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
from genai_core.api_helper.types import StatusResponse
from genai_core.aws_strands.types import AgentConfiguration
from genai_core.bedrock.types import (
    AgentInferenceConfiguration,
    KnowledgeBaseInferenceConfiguration,
)

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-strandsCfgRoute")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
CONFIGURATION_TABLE_NAME = os.environ["AGENTS_TABLE_NAME"]
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(CONFIGURATION_TABLE_NAME)  # type: ignore
# -------------------------------------------------------------------- #

# ---- Queries ---- #
# listStrandsAgents: [String!]! @aws_cognito_user_pools
# listStrandAgentVersion(agentName: String!): [Int!]! @aws_cognito_user_pools
# getStrandsAgentConfig(agentName: String!, agentVersion: String!): String

# --- Mutations --- #
#    createStrandsAgentConfig(agentName: String!, configValue: String!): AdminOpsResult @aws_cognito_user_pools


@router.resolver(field_name="createStrandsAgentConfig")
@tracer.capture_method
@fetch_user_id(router)
def create_strands_agent_cfg(user_id: str, agentName: str, configValue: str) -> Mapping:
    response = {
        "id": agentName,
        "status": StatusResponse.UNKNOWN_ERROR.value,
    }
    try:
        loaded_cfg = AgentConfiguration.model_validate_json(configValue)
    except (json.JSONDecodeError, pydantic.ValidationError):
        logger.error("Invalid configuration")
        response["status"] = StatusResponse.INVALID_CONFIG.value
        return response

    try:
        # Check if agent already exists to determine version
        response_query = TABLE.query(
            KeyConditionExpression="AgentName = :agent_name",
            ExpressionAttributeValues={":agent_name": agentName},
            ScanIndexForward=False,  # Sort descending to get latest version first
            Limit=1,
        )

        agent_version = 1
        if response_query["Items"]:
            existing_item = response_query["Items"][0]
            latest_version = existing_item["AgentVersion"]
            agent_version = latest_version + 1

            # Check authorization: only allow if user created it or it's not private
            if (
                existing_item.get("IsPrivate", True)
                and existing_item.get("CreatedBy") != user_id
            ):
                response["status"] = StatusResponse.ALREADY_EXISTS.value
                return response

        # Put new item to table
        TABLE.put_item(
            Item={
                "AgentName": agentName,
                "AgentVersion": agent_version,
                "CreatedBy": user_id,
                "IsPrivate": True,
                "Instructions": loaded_cfg.instructions,
                "Tools": [tool.model_dump() for tool in loaded_cfg.tools],
                "ToolsParams": loaded_cfg.toolParameters,
            }
        )

        response["status"] = StatusResponse.SUCCESSFUL.value
        logger.info(f"Created agent config: {agentName} v{agent_version}")

    except ClientError as e:
        logger.error(f"DynamoDB error: {e}")
        response["status"] = StatusResponse.SERVICE_ERROR.value
    except Exception as e:
        logger.error(f"Unexpected error: {e}")
        response["status"] = StatusResponse.UNKNOWN_ERROR.value

    return response
