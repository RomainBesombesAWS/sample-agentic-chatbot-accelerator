# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from __future__ import annotations

import json
import os
import time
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
STACK_ID = os.environ.get("STACK_ID", "logos")
AGENT_CORE_RUNTIME_TABLE = os.environ["AGENT_CORE_RUNTIME_TABLE"]
AGENT_CORE_SUMMARY_TABLE = os.environ["AGENT_CORE_SUMMARY_TABLE"]
GRAPHQL_ENDPOINT = os.environ["GRAPHQL_ENDPOINT"]
# ---------------------------------------------------------- #

# --------------- Boto3 Clients/Resource ------------------- #
BAC_CLIENT = boto3.client("bedrock-agentcore-control")
TABLE = boto3.resource("dynamodb").Table(AGENT_CORE_RUNTIME_TABLE)  # type: ignore
SUMMARY_TABLE = boto3.resource("dynamodb").Table(AGENT_CORE_SUMMARY_TABLE)  # type: ignore
# ---------------------------------------------------------- #


# Routes
@app.resolver(type_name="Mutation", field_name="createAgentCoreRuntime")
def create_agent_runtime(agentName: str, configValue: str) -> dict:
    # TODO - strong type checking of the configuration ?? repeated code but better than having it fail when it runs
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

    created_at = int(time.time())

    api_args = {
        "agentRuntimeArtifact": {
            "containerConfiguration": {
                "containerUri": CONTAINER_URI,
            }
        },
        "networkConfiguration": {"networkMode": "PUBLIC"},
        "roleArn": AGENT_CORE_RUNTIME_ROLE_ARN,
        "environmentVariables": {
            "tableName": AGENT_CORE_RUNTIME_TABLE,
            "agentName": agentName,
            "createdAt": str(created_at),
            "apiEndpoint": GRAPHQL_ENDPOINT,
            # "awsRegion": os.environ[
            #     "AWS_REGION"
            # ],
        },
    }
    if agent_runtime_id:
        logger.info(f"Agent {agentName} already exists --> updating version of runtime")
        api_args["agentRuntimeId"] = agent_runtime_id
    else:
        logger.info(f"Creating a new AgentCore runtime for agent {agentName}")
        api_args["agentRuntimeName"] = agentName
        api_args["tags"] = {
            "Stack": STACK_ID,
            "Environment": ENV_PREFIX,
        }

    api_func = (
        BAC_CLIENT.update_agent_runtime
        if agent_runtime_id
        else BAC_CLIENT.create_agent_runtime
    )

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

    try:
        _update_tables(
            props={
                "AgentName": agentName,
                "CreatedAt": created_at,
                "ConfigurationValue": configValue,
                "AgentRuntimeArn": agent_runtime_arn,
                "AgentRuntimeId": agent_runtime_id,
                "AgentRuntimeVersion": agent_runtime_version,
            }
        )
    except ClientError as err:
        logger.error(
            "Failed to save metadata to DynamoDB table", extra={"rawMessage": str(err)}
        )
        logger.exception(err)
        return {"status": StatusResponse.SERVICE_ERROR.value}

    return {
        "status": StatusResponse.SUCCESSFUL.value,
        "agentRuntimeArn": agent_runtime_arn,
        "agentRuntimeId": agent_runtime_id,
        "agentRuntimeVersion": agent_runtime_version,
    }


@app.resolver(type_name="Query", field_name="listRuntimeAgents")
def list_runtime_agents() -> list[dict]:
    try:
        response = SUMMARY_TABLE.scan()
        items = response["Items"]

        while "LastEvaluatedKey" in response:
            response = SUMMARY_TABLE.scan(
                ExclusiveStartKey=response["LastEvaluatedKey"]
            )
            items.extend(response["Items"])

        logger.info("Items", extra={"dynamoItems": items})

    except ClientError as err:
        logger.error(
            "Scan operation of table failed",
            extra={"rawErrorMessage": str(err)},
        )
        return []

    return [
        {
            "agentName": item.get("AgentName", "???"),
            "agentRuntimeId": item.get("AgentRuntimeId", "???"),
            "numberOfVersion": item.get("NumberOfVersions", "0"),
            "qualifierToVersion": json.dumps(
                item.get("QualifierToVersion", {}), default=str
            ),
        }
        for item in items
    ]


# Helpers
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


def _update_tables(props):
    logger.info("Properties to put into tables", extra={"props": props})
    TABLE.put_item(
        Item=props,
    )

    agent_name = props.get("AgentName", "")
    agent_version = props.get("AgentRuntimeVersion", -1)
    if _agent_already_exist(agent_name):
        logger.info(f"Updating the summary line that corresponds to agent {agent_name}")
        response = SUMMARY_TABLE.get_item(Key={"AgentName": props.get("AgentName", "")})
        current_item = response.get("Item", {})
        qualifier_to_version = current_item.get("QualifierToVersion", {})
        number_of_versions = current_item.get("NumberOfVersions", "0")

        qualifier_to_version["DEFAULT"] = str(agent_version)
        number_of_versions += int(number_of_versions) + 1

        SUMMARY_TABLE.update_item(
            Key={"AgentName": agent_name},
            UpdateExpression="SET QualifierToVersion = :qtv, NumberOfVersions = :nov",
            ExpressionAttributeValues={
                ":qtv": qualifier_to_version,
                ":nov": str(number_of_versions),
            },
        )
    else:
        logger.info(
            f"Creating a new summary line that corresponds to agent {agent_name}"
        )
        SUMMARY_TABLE.put_item(
            Item={
                "AgentName": props.get("AgentName", ""),
                "AgentRuntimeArn": props.get("AgentRuntimeArn", ""),
                "AgentRuntimeId": props.get("AgentRuntimeId", ""),
                "QualifierToVersion": {"DEFAULT": 1},
                "NumberOfVersions": 1,
            }
        )


def _agent_already_exist(agent_name: str) -> bool:
    try:
        response = SUMMARY_TABLE.get_item(Key={"AgentName": agent_name})
        return "Item" in response
    except ClientError:
        return False


# Handler
@logger.inject_lambda_context(correlation_id_path=correlation_paths.APPSYNC_RESOLVER)
def handler(event: dict, context: LambdaContext):
    return app.resolve(event, context)
