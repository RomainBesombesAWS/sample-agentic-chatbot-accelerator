# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import json
import os
from typing import Mapping, Sequence

import boto3
import pydantic
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.graphql_appsync.router import Router
from botocore.exceptions import ClientError
from genai_core.api_helper.agents import get_strands_configuration_impl
from genai_core.api_helper.auth import fetch_user_id
from genai_core.api_helper.types import StatusResponse
from genai_core.aws_strands.tools.registry import get_available_tools
from genai_core.aws_strands.types import AgentConfiguration

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-strandsCfgRoute")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables -------------------- #
AGENT_TABLE_NAME = os.environ["AGENTS_TABLE_NAME"]
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(AGENT_TABLE_NAME)  # type: ignore
# -------------------------------------------------------------------- #


# ---- Queries ---- #
# listStrandsAgents: [String!]! @aws_cognito_user_pools
@router.resolver(field_name="listStrandsAgents")
@tracer.capture_method
@fetch_user_id(router)
def list_agents(user_id: str) -> Sequence[Mapping]:
    try:
        # Scan table to get all agent data
        response = TABLE.scan(
            FilterExpression="CreatedBy = :user_id OR IsPrivate = :false",
            ExpressionAttributeValues={":user_id": user_id, ":false": False},
            ProjectionExpression="AgentName, AgentVersion, IsPrivate, CreatedBy",
        )

        # Group by agent name and calculate metadata
        agents_data = {}
        for item in response["Items"]:
            agent_name = item["AgentName"]
            agent_version = item["AgentVersion"]
            is_private = item.get("IsPrivate", True)

            if agent_name not in agents_data:
                agents_data[agent_name] = {
                    "agentName": agent_name,
                    "isPrivate": is_private,
                    "versions": [],
                    "latestVersion": agent_version,
                }

            agents_data[agent_name]["versions"].append(agent_version)
            if agent_version > agents_data[agent_name]["latestVersion"]:
                agents_data[agent_name]["latestVersion"] = agent_version

        # Format final result
        result = []
        for agent_data in agents_data.values():
            result.append(
                {
                    "agentName": agent_data["agentName"],
                    "isPrivate": agent_data["isPrivate"],
                    "numberOfVersions": len(agent_data["versions"]),
                    "latestVersion": agent_data["latestVersion"],
                }
            )

        return result

    except Exception as e:
        logger.error(f"Error listing agents: {e}")
        return []


@router.resolver(field_name="listStrandAgentVersion")
@tracer.capture_method
@fetch_user_id(router)
def list_agent_versions(user_id: str, agentName: str) -> Sequence[int]:
    try:
        # Query all versions of the specific agent
        response = TABLE.query(
            KeyConditionExpression="AgentName = :agent_name",
            ExpressionAttributeValues={":agent_name": agentName},
            ProjectionExpression="AgentVersion, IsPrivate, CreatedBy",
        )

        versions = []
        for item in response["Items"]:
            # Check authorization: only include if user created it or it's not private
            if item.get("CreatedBy") == user_id or not item.get("IsPrivate", True):
                versions.append(item["AgentVersion"])

        return sorted(versions, reverse=True)

    except Exception as e:
        logger.error(f"Error listing agent versions: {e}")
        return []


@router.resolver(field_name="getStrandsAgentConfig")
@tracer.capture_method
@fetch_user_id(router)
def get_strands_agent_config(user_id: str, agentName: str, agentVersion: int) -> str:
    cfg = get_strands_configuration_impl(
        TABLE, user_id, agentName, agentVersion, logger
    )
    return cfg.model_dump_json()


@router.resolver(field_name="listAvailableTools")
@tracer.capture_method
@fetch_user_id(router)
def list_tools(user_id: str) -> Sequence[Mapping]:
    logger.info(f"User ID {user_id} is querying available tools")
    temp = get_available_tools()
    logger.info(temp)
    return temp


# --- Mutations --- #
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
