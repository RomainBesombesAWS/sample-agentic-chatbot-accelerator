# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from __future__ import annotations

import json
import os
import time
from typing import TYPE_CHECKING, Callable, Optional

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler import AppSyncResolver
from aws_lambda_powertools.logging import correlation_paths
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError
from genai_core.api_helper.types import AgentConfiguration, StatusResponse
from pydantic import ValidationError
from retry import retry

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
ENVIRONMENT_TAG = os.environ.get("ENVIRONMENT_TAG")
STACK_TAG = os.environ.get("STACK_TAG", "logos")
AGENT_CORE_RUNTIME_TABLE = os.environ["AGENT_CORE_RUNTIME_TABLE"]
AGENT_CORE_SUMMARY_TABLE = os.environ["AGENT_CORE_SUMMARY_TABLE"]
TOOL_REGISTRY_TABLE = os.environ["TOOL_REGISTRY_TABLE"]
MESSAGE_TOPIC_ARN = os.environ["MESSAGE_TOPIC_ARN"]
ACCOUNT_ID = os.environ["ACCOUNT_ID"]
EVENT_EXPIRE_DAYS = int(os.environ.get("EVENT_EXPIRE_DAYS", "90"))
# ---------------------------------------------------------- #

# --------------- Boto3 Clients/Resource ------------------- #
BAC_CLIENT = boto3.client("bedrock-agentcore-control")
TABLE = boto3.resource("dynamodb").Table(AGENT_CORE_RUNTIME_TABLE)  # type: ignore
SUMMARY_TABLE = boto3.resource("dynamodb").Table(AGENT_CORE_SUMMARY_TABLE)  # type: ignore
# ---------------------------------------------------------- #


# Routes
@app.resolver(type_name="Mutation", field_name="createAgentCoreRuntime")
def create_agent_runtime(agentName: str, configValue: str) -> dict:
    """Creates or updates an AWS Bedrock AgentCore Runtime.

    Args:
        agentName (str): Name of the agent runtime to create or update
        configValue (str): JSON string containing the agent configuration

    Returns:
        dict: Response containing status and runtime metadata with keys:
            - status: Operation status (SUCCESSFUL, INVALID_CONFIG, or SERVICE_ERROR)
            - agentRuntimeArn: ARN of the created/updated runtime (if successful)
            - agentRuntimeId: ID of the created/updated runtime (if successful)
            - agentRuntimeVersion: Version of the created/updated runtime (if successful)
    """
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
        AgentConfiguration.model_validate_json(configValue)
    except ValidationError as err:
        logger.error(
            "The configuration value is not a valid agent configuration",
            extra={"rawErrorMessage": str(err)},
        )
        return {"status": StatusResponse.INVALID_CONFIG.value}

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
            "toolRegistry": TOOL_REGISTRY_TABLE,
            "agentName": agentName,
            "createdAt": str(created_at),
            "messageTopicArn": MESSAGE_TOPIC_ARN,
            "accountId": ACCOUNT_ID,
        },
    }
    if agent_runtime_id:
        logger.info(f"Agent {agentName} already exists --> updating version of runtime")
        api_args["agentRuntimeId"] = agent_runtime_id

        # Attach or create memory
        if parsed_config.get("useMemory", False):
            memory_ids = _list_memories()
            already_existing_memory = next(
                (m for m in memory_ids if m.startswith(agentName)), None
            )

            if already_existing_memory:
                logger.info(
                    f"Attaching previously created AgentCore memory {already_existing_memory}"
                )
                api_args["environmentVariables"]["memoryId"] = already_existing_memory
            else:
                logger.info(f"Creating a new AgentCore memory for agent {agentName}")
                memory_id = _create_agent_core_memory(name=f"{agentName}Memory")
                api_args["environmentVariables"]["memoryId"] = memory_id

    else:
        if parsed_config.get("useMemory", False):
            try:
                logger.info(f"Creating a new AgentCore memory for agent {agentName}")
                memory_id = _create_agent_core_memory(name=f"{agentName}Memory")
                api_args["environmentVariables"]["memoryId"] = memory_id
            except ClientError as err:
                logger.error(
                    "Failed to create AgentCore Memory",
                    extra={"rawErrorMessage": str(err)},
                )
                logger.exception(err)
                return {"status": StatusResponse.SERVICE_ERROR.value}

        logger.info(f"Creating a new AgentCore runtime for agent {agentName}")
        api_args["agentRuntimeName"] = agentName
        api_args["tags"] = {
            "Stack": STACK_TAG,
        }
        if ENVIRONMENT_TAG:
            api_args["tags"]["Environment"] = ENVIRONMENT_TAG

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

    status = _check_on_agent_creation(agent_runtime_id, agent_runtime_version)

    if status != "READY":
        logger.error(f"Agent is not ready: {status}")
        return {"status": StatusResponse.SERVICE_ERROR.value}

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
    """Retrieves all agent runtime summaries from DynamoDB.

    Returns:
        list[dict]: List of agent runtime summaries, each containing:
            - agentName: Name of the agent
            - agentRuntimeId: Runtime ID of the agent
            - numberOfVersion: Number of versions for the agent
            - qualifierToVersion: JSON string mapping qualifiers to versions
    """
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


@app.resolver(type_name="Query", field_name="getRuntimeConfigurationByVersion")
def get_runtime_cfg_by_version(agentName: str, agentVersion: str) -> str:
    """Retrieves agent runtime configuration for a specific version.

    Args:
        agentName (str): Name of the agent
        agentVersion (str): Version of the agent runtime

    Returns:
        str: JSON configuration string for the specified agent version, empty string if not found
    """
    try:
        response = TABLE.query(
            IndexName="byAgentNameAndVersion",
            KeyConditionExpression=Key("AgentName").eq(agentName)
            & Key("AgentRuntimeVersion").eq(agentVersion),
        )
        items = response.get("Items", [])
        return items[0].get("ConfigurationValue", "") if items else ""
    except ClientError as err:
        logger.error(
            "Failed to query runtime configuration", extra={"rawErrorMessage": str(err)}
        )
        return ""


@app.resolver(type_name="Query", field_name="getRuntimeConfigurationByQualifier")
def get_runtime_cfg_by_qualifier(agentName: str, qualifier: str) -> str:
    """Retrieves agent runtime configuration using a qualifier.

    Args:
        agentName (str): Name of the agent
        qualifier (str): Qualifier to map to a specific version

    Returns:
        str: JSON configuration string for the agent version mapped to the qualifier, empty string if not found
    """
    return _get_runtime_cfg_by_qualifier_impl(agentName, qualifier)


@app.resolver(type_name="Query", field_name="getDefaultRuntimeConfiguration")
def get_default_runtime_cfg(agentName: str) -> str:
    """Retrieves the default runtime configuration for an agent.

    Args:
        agentName (str): Name of the agent

    Returns:
        str: JSON configuration string for the default agent version, empty string if not found
    """
    return _get_runtime_cfg_by_qualifier_impl(agentName, "DEFAULT")


@app.resolver(type_name="Mutation", field_name="tagAgentCoreRuntime")
def tag_agent_core_runtime(
    agentName: str,
    agentRuntimeId: str,
    currentQualifierToVersion: str,
    agentVersion: str,
    qualifier: str,
    description: Optional[str] = None,
) -> str:
    """Creates an agent runtime endpoint with a qualifier and updates version mapping.

    Args:
        agentName (str): Name of the agent
        agentRuntimeId (str): ID of the agent runtime
        currentQualifierToVersion (str): JSON string mapping current qualifiers to versions
        agentVersion (str): Version of the agent runtime to tag
        qualifier (str): Qualifier name for the endpoint
        description (Optional[str], optional): Description for the endpoint. Defaults to None.

    Returns:
        str: The qualifier name if successful, empty string if failed
    """
    # create the runtime endpoint
    try:
        args = {
            "agentRuntimeId": agentRuntimeId,
            "name": qualifier,
            "agentRuntimeVersion": agentVersion,
            "tags": {
                "Stack": STACK_TAG,
                "Environment": ENVIRONMENT_TAG,
            },
        }
        if description:
            args["description"] = description
        BAC_CLIENT.create_agent_runtime_endpoint(**args)
    except ClientError as err:
        logger.error(
            "Failed to create agent endpoint", extra={"rawErrorMessage": str(err)}
        )
        return ""

    status = _check_on_endpoint_creation(agentRuntimeId, qualifier)
    if status != "READY":
        logger.info(f"Endpoint creation failed: {status}")
        return ""
    logger.info("Created endpoint")

    # update the SUMMARY_TABLE
    qualifier_to_version = json.loads(currentQualifierToVersion)
    qualifier_to_version[qualifier] = int(agentVersion)

    try:
        SUMMARY_TABLE.update_item(
            Key={"AgentName": agentName},
            UpdateExpression="SET QualifierToVersion = :qtv",
            ExpressionAttributeValues={
                ":qtv": qualifier_to_version,
            },
        )
    except ClientError as err:
        logger.error(
            "Failed to update the runtime summary table",
            extra={"rawErrorMessage": str(err)},
        )
        return ""

    logger.info(
        "Updated qualifier to version",
        extra={"qualifierToVersion": qualifier_to_version},
    )

    return qualifier


@app.resolver(type_name="Query", field_name="listAgentVersions")
def list_agent_versions(agentRuntimeId: str) -> list[str]:
    """Lists all available versions for a specific agent runtime.

    Args:
        agentRuntimeId (str): The unique identifier of the agent runtime

    Returns:
        list[str]: List of agent runtime version strings
    """
    return _explore_agent_property(
        agentRuntimeId,
        "agentRuntimeVersion",
        BAC_CLIENT.list_agent_runtime_versions,
        root_key="agentRuntimes",
    )


@app.resolver(type_name="Query", field_name="listAgentEndpoints")
def list_agent_endpoints(agentRuntimeId: str) -> list[str]:
    """Lists all endpoint names for a specific agent runtime.

    Args:
        agentRuntimeId (str): The unique identifier of the agent runtime

    Returns:
        list[str]: List of endpoint names
    """
    return _explore_agent_property(
        agentRuntimeId,
        "name",
        BAC_CLIENT.list_agent_runtime_endpoints,
        root_key="runtimeEndpoints",
    )


@app.resolver(type_name="Mutation", field_name="deleteAgentRuntime")
def delete_agent_runtime(agentName: str, agentRuntimeId: str) -> str:
    # Need to delete endpoints before the actual agent
    endpoints = _list_agent_runtime_endpoints(agentRuntimeId)
    for endpoint_name in endpoints:
        if endpoint_name != "DEFAULT":
            try:
                BAC_CLIENT.delete_agent_runtime_endpoint(
                    agentRuntimeId=agentRuntimeId, endpointName=endpoint_name
                )
                logger.info(
                    f"Initialized deletion of endpoint {endpoint_name} associated with agent {agentName}"
                )
            except ClientError as err:
                logger.error(
                    "Failed to delete agent runtime endpoint",
                    extra={"rawErrorMessage": str(err)},
                )
                return ""

    _check_on_endpoint_deletion(agentRuntimeId)
    logger.info("All custom endpoints have been removed")

    try:
        BAC_CLIENT.delete_agent_runtime(agentRuntimeId=agentRuntimeId)
    except ClientError as err:
        logger.error(
            "Failed to delete agent runtime", extra={"rawErrorMessage": str(err)}
        )
        return ""

    try:
        SUMMARY_TABLE.delete_item(Key={"AgentName": agentName})
    except ClientError as err:
        logger.error(
            "Failed to delete from summary table", extra={"rawErrorMessage": str(err)}
        )

    return agentRuntimeId


@app.resolver(type_name="Mutation", field_name="deleteAgentRuntimeEndpoints")
def delete_agent_runtime_endpoint(
    agentName: str, agentRuntimeId: str, endpointNames: list[str]
) -> str:
    try:
        for endpoint_name in endpointNames:
            BAC_CLIENT.delete_agent_runtime_endpoint(
                agentRuntimeId=agentRuntimeId, endpointName=endpoint_name
            )
            logger.info(
                f"Initialized deletion of endpoint {endpoint_name} associated with agent {agentName}"
            )
    except ClientError as err:
        logger.error(
            "Failed to delete agent runtime endpoint",
            extra={"rawErrorMessage": str(err)},
        )
        return ""

    try:
        response = SUMMARY_TABLE.query(
            KeyConditionExpression="AgentName = :agent",
            ExpressionAttributeValues={":agent": agentName},
        )
        items = response.get("Items", [])
        if not items:
            logger.error(f"Agent {agentName} not found")
            return ""
        qualifier_to_version = items[0].get("QualifierToVersion", {})

        logger.info(
            "Retrieved object that map qualifiers to versions",
            extra={"qualifierToVersion": qualifier_to_version},
        )
        for endpoint_name in endpointNames:
            if endpoint_name in qualifier_to_version:
                del qualifier_to_version[endpoint_name]
                logger.info(f"Removed qualifier {endpoint_name}")

        SUMMARY_TABLE.update_item(
            Key={"AgentName": agentName},
            UpdateExpression="SET QualifierToVersion = :qtv",
            ExpressionAttributeValues={
                ":qtv": qualifier_to_version,
            },
        )
    except ClientError as err:
        logger.error(
            "Failed to update qualifiers in summary table",
            extra={"rawErrorMessage": str(err)},
        )

    return endpoint_name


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
        new_nb_versions = int(number_of_versions) + 1

        SUMMARY_TABLE.update_item(
            Key={"AgentName": agent_name},
            UpdateExpression="SET QualifierToVersion = :qtv, NumberOfVersions = :nov",
            ExpressionAttributeValues={
                ":qtv": qualifier_to_version,
                ":nov": str(new_nb_versions),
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


def _get_runtime_cfg_by_qualifier_impl(agentName: str, qualifier: str) -> str:
    try:
        response = SUMMARY_TABLE.query(
            KeyConditionExpression="AgentName = :agent",
            ExpressionAttributeValues={":agent": agentName},
        )
        items = response.get("Items", [])
        if not items:
            logger.error(f"Agent {agentName} not found")
            return ""
        qualifier_to_version = items[0].get("QualifierToVersion", {})

        logger.info(
            "Retrieved object that map qualifiers to versions",
            extra={"qualifierToVersion": qualifier_to_version},
        )

        if qualifier not in qualifier_to_version:
            logger.error(f"Agent {agentName} has no qualifier {qualifier}")
            return ""

        response = TABLE.query(
            IndexName="byAgentNameAndVersion",
            KeyConditionExpression=Key("AgentName").eq(agentName)
            & Key("AgentRuntimeVersion").eq(str(qualifier_to_version[qualifier])),
        )
        items = response.get("Items", [])
        return items[0].get("ConfigurationValue", "") if items else ""
    except ClientError as err:
        logger.error(
            "Failed to query runtime configuration", extra={"rawErrorMessage": str(err)}
        )
        logger.exception(err)
        return ""


def _list_agent_runtime_endpoints(agent_runtime_id: str) -> list[str]:
    endpoints = []
    try:
        response = BAC_CLIENT.list_agent_runtime_endpoints(
            agentRuntimeId=agent_runtime_id,
            maxResults=100,
        )
        endpoints.extend(
            [elem.get("name") for elem in response.get("runtimeEndpoints", [])]
        )
        while response.get("nextToken"):
            response = BAC_CLIENT.list_agent_runtime_endpoints(
                agentRuntimeId=agent_runtime_id,
                maxResults=100,
                nextToken=response["nextToken"],
            )
    except ClientError as err:
        logger.error(
            f"Failed to list endpoints of runtime {agent_runtime_id}",
            extra={"rawErrorMsg": str(err)},
        )

    logger.info("Retrieved endpoint names", extra={"endpointNames": endpoints})

    return endpoints


def _explore_agent_property(
    runtime_id: str, prop_name: str, func: Callable, root_key: str
) -> list[str]:
    props = []
    try:
        response = func(agentRuntimeId=runtime_id, maxResults=100)
        props.extend(
            [
                elem.get(prop_name, "")
                for elem in response.get(root_key, [])
                if elem.get("status", "") == "READY"
            ]
        )

        while response.get("nextToken"):
            response = func(agentRuntimeId=runtime_id, maxResults=100)
            props.extend(
                [
                    elem.get(prop_name, "")
                    for elem in response.get("agentRuntimes", [])
                    if elem.get("status", "") == "READY"
                ]
            )

    except ClientError as err:
        logger.error(
            "Failed to retrieve agent properties", extra={"rawErrorMessage": str(err)}
        )
        return []
    return props


def _create_agent_core_memory(
    name: str,
    event_expiry_days: int = EVENT_EXPIRE_DAYS,
) -> str:
    """Create a memory with simplified configuration."""
    params = {
        "name": name,
        "eventExpiryDuration": event_expiry_days,
        "tags": {
            "Stack": STACK_TAG,
        },
    }
    if ENVIRONMENT_TAG:
        params["tags"]["Environment"] = ENVIRONMENT_TAG

    response = BAC_CLIENT.create_memory(**params)

    logger.info("Memory creation initialized", extra={"apiResponse": response})

    return response.get("memory", {}).get("id", "")


def _list_memories() -> list[str]:
    memory_ids = []
    try:
        response = BAC_CLIENT.list_memories(maxResults=100)
        memory_ids.extend(
            [
                elem.get("id", "")
                for elem in response.get("memories", [])
                if elem.get("status", "") == "ACTIVE"
            ]
        )

        while response.get("nextToken"):
            response = BAC_CLIENT.list_memories(
                maxResults=100, nextToken=response.get("nextToken")
            )
            memory_ids.extend(
                [
                    elem.get("id", "")
                    for elem in response.get("memories", [])
                    if elem.get("status", "") == "ACTIVE"
                ]
            )

    except ClientError as err:
        logger.error(
            "Failed to retrieve AgentCore Memories", extra={"rawErrorMessage": str(err)}
        )
        return []
    return memory_ids


class OperationInProgress(Exception):
    """Custom exception used to raise in retry function if operation hasn't reached a final state"""

    ...


@retry(OperationInProgress, delay=1, tries=100)
def _check_on_agent_creation(runtime_id: str, version: str) -> str:
    """Check on the runtime creation"""
    response = BAC_CLIENT.get_agent_runtime(
        agentRuntimeId=runtime_id, agentRuntimeVersion=version
    )
    status = response.get("status")
    if status in ("CREATING", "UPDATING", "DELETING"):
        logger.info(f"Waiting for agent runtime {runtime_id} to be ready...")
        raise OperationInProgress
    return status


@retry(OperationInProgress, delay=1, tries=100)
def _check_on_endpoint_creation(runtime_id: str, qualifier: str) -> str:
    """Check on runtime endpoint creation"""
    response = BAC_CLIENT.get_agent_runtime_endpoint(
        agentRuntimeId=runtime_id, endpointName=qualifier
    )
    status = response.get("status")
    if status in ("CREATING", "UPDATING", "DELETING"):
        logger.info(f"Waiting for endpoint {qualifier} to be ready...")
        raise OperationInProgress
    return status


@retry(OperationInProgress, delay=1, tries=100)
def _check_on_endpoint_deletion(runtime_id) -> None:
    """Check on custom endpoint deletion to be completed"""
    endpoints = _list_agent_runtime_endpoints(runtime_id)
    if len(endpoints) > 1 or endpoints[0] != "DEFAULT":
        logger.info("Waiting for all endpoints to be removed...")
        raise OperationInProgress
    logger.info(f"Runtime {runtime_id} has only the DEFAULT endpoint")


# Handler
@logger.inject_lambda_context(correlation_id_path=correlation_paths.APPSYNC_RESOLVER)
def handler(event: dict, context: LambdaContext):
    return app.resolve(event, context)
