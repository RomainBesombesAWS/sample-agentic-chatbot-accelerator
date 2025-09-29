# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from __future__ import annotations

import json
import os
from typing import TYPE_CHECKING, Optional

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import AppSyncResolver
from aws_lambda_powertools.logging import correlation_paths
from botocore.exceptions import ClientError
from genai_core.api_helper.types import StatusResponse

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------- Lambda Powertools -------------------- #
tracer = Tracer()
logger = Logger(service="graphQL-createAgentCoreRuntime")
app = AppSyncResolver()
# ---------------------------------------------------------- #

# -------------------- Env Variables ----------------------- #
AGENT_TABLE_NAME = None
CONTAINER_URI = os.environ["CONTAINER_URI"]
AGENT_CORE_RUNTIME_ROLE_ARN = os.environ["AGENT_CORE_RUNTIME_ROLE_ARN"]
ENV_PREFIX = os.environ.get("ENV_PREFIX", "dev")
STACK_ID = os.environ.get("STACK_ID", "logosstack")
# ---------------------------------------------------------- #

# --------------- Boto3 Clients/Resource ------------------- #
BAC_CLIENT = boto3.client("bedrock-agentcore-control")
# ---------------------------------------------------------- #


@app.resolver(type_name="Mutation", field_name="createAgentCoreRuntime")
def create_agent_runtime(agentName: str, configValue: str) -> dict:
    try:
        parsed_config = json.loads(configValue)
    except json.decoder.JSONDecodeError as err:
        logger.error(
            "The configuration value is not a valid JSON string",
            extra={"rawErrorMessage": str(err)},
        )
        return {"status": StatusResponse.INVALID_CONFIG.value}

    logger.info(
        "Create a new AgentCore Runtime",
        extra={
            "arguments": {
                "name": agentName,
                "configuration": parsed_config,
            }
        },
    )

    try:
        agent_runtime_id = _get_runtime_id(agentName)
    except ClientError as err:
        logger.error(
            "Failed to list AgentCore Runtimes", extra={"rawErrorMessage": str(err)}
        )
        logger.exception(err)
        return {"status": StatusResponse.SERVICE_ERROR.value}

    api_args = {
        "agentRuntimeArtifact": {
            "containerConfiguration": {
                "containerUri": CONTAINER_URI,
            }
        },
        "networkConfiguration": {"networkMode": "PUBLIC"},
        "roleArn": AGENT_CORE_RUNTIME_ROLE_ARN,
        "environmentVariables": {
            "configuration": configValue,
        },
    }
    if agent_runtime_id:
        logger.info(f"Agent {agentName} already exists --> updating version of runtime")
        api_args["agentRuntimeId"] = agent_runtime_id
    else:
        logger.info(f"Creating a new AgentCore runtime for agent {agentName}")
        api_args["agentRuntimeName"] = agentName

    api_func = (
        BAC_CLIENT.update_agent_runtime
        if agent_runtime_id
        else BAC_CLIENT.create_agent_runtime
    )

    # TODO add strong Pydantic checking
    try:
        response = api_func(**api_args)
    except ClientError as err:
        logger.error(
            "Failed to created AgentCore Runtime", extra={"rawErrorMessage": str(err)}
        )
        logger.exception(err)
        return {"status": StatusResponse.SERVICE_ERROR.value}

    agent_runtime_arn = response.get("agentRuntimeArn")
    agent_runtime_id = response.get("agentRuntimeId")
    agent_runtime_version = response.get("agentRuntimeVersion")

    logger.info(
        "New AgentCore Runtime endpoint correctly created",
        extra={
            "metadata": {
                "agentRuntimeArn": agent_runtime_arn,
                "agentRuntimeId": agent_runtime_id,
                "agentRuntimeVersion": agent_runtime_version,
            }
        },
    )

    # TODO save to table

    return {
        "status": StatusResponse.SUCCESSFUL.value,
        "agentRuntimeArn": agent_runtime_arn,
        "agentRuntimeId": agent_runtime_id,
        "agentRuntimeVersion": agent_runtime_version,
    }


def _get_runtime_id(agent_name: str) -> Optional[str]:
    next_token = None
    agent_runtime_id: Optional[str] = None
    while True:
        api_arguments = {"maxResults": 100}
        if next_token:
            api_arguments["nextToken"] = next_token
        response = BAC_CLIENT.list_agent_runtimes(**api_arguments)
        next_token = response.get("nextToken")
        for elem in response.get("agentRuntimes", []):
            if elem["agentRuntimeName"] == agent_name:
                agent_runtime_id = elem["agentRuntimeId"]

        if not next_token or agent_runtime_id:
            break

    return agent_runtime_id


@logger.inject_lambda_context(correlation_id_path=correlation_paths.APPSYNC_RESOLVER)
def handler(event: dict, context: LambdaContext):
    return app.resolve(event, context)
