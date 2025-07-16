# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
from typing import Mapping, Sequence

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from botocore.exceptions import ClientError
from genai_core.api_helper.auth import fetch_user_id

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-bedrockAgentRoute")
# -------------------------------------------------------------------- #

# ---------------------- AWS CLIENTS/RESOURCES ----------------------- #
BEDROCK_AGENT_CLIENT = boto3.client("bedrock-agent")
DYNAMO_DB_RESOURCE = boto3.resource("dynamodb")
S3_CLIENT = boto3.client("s3")
EVENTS_CLIENT = boto3.client("events")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
AWS_REGION = os.environ.get("AWS_DEFAULT_REGION")
AWS_ACCOUNT = boto3.client("sts").get_caller_identity().get("Account")
ENV_PREFIX = os.environ.get("ENV_PREFIX")
DOCUMENT_TABLE_NAME = os.environ.get("DOCUMENT_TABLE_NAME")
KB_INVENTORY_TABLE_NAME = os.environ.get("KB_INVENTORY_TABLE_NAME")
KB_ROLE_ARN = os.environ.get("KB_ROLE_ARN")
COLLECTION_ID = os.environ.get("COLLECTION_ID")
STACK_NAME = os.environ.get("STACK_NAME", "Logos")
DATA_BUCKET_ARN = os.environ.get("DATA_BUCKET_ARN")
START_PIPELINE_QUEUE_ARN = os.environ["START_PIPELINE_QUEUE_ARN"]
# ------------------------------------------------------------------------ #


@router.resolver(field_name="listBedrockAgents")
@tracer.capture_method
@fetch_user_id(router)
def list_bedrock_agents(user_id: str) -> Sequence[Mapping]:
    """List all Bedrock agents associated with the current stack and environment.

    Args:
        user_id (str): ID of the user making the request

    Returns:
        Sequence[Mapping]: List of agent details containing:
            - id: Agent ID
            - name: Agent name

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    list_of_agents = []
    logger.info(f"User {user_id} is querying the list of agents")
    try:
        response = BEDROCK_AGENT_CLIENT.list_agents()
        agent_ids = [elem["agentId"] for elem in response["agentSummaries"]]
        agent_names = [elem["agentName"] for elem in response["agentSummaries"]]
        agent_arns = [
            BEDROCK_AGENT_CLIENT.get_agent(agentId=elem)["agent"]["agentArn"]
            for elem in agent_ids
        ]
        for agent_id, agent_name, agent_arn in zip(agent_ids, agent_names, agent_arns):
            tags = BEDROCK_AGENT_CLIENT.list_tags_for_resource(resourceArn=agent_arn)[
                "tags"
            ]

            if (
                tags.get("Stack") == STACK_NAME
                and tags.get("Environment") == ENV_PREFIX
            ):
                logger.info(f"Found agent {agent_name}")
                list_of_agents.append(
                    {
                        "id": agent_id,
                        "name": agent_name,
                    }
                )

    except ClientError as err:
        logger.exception(err)
        raise

    return list_of_agents


@router.resolver(field_name="listAgentAliases")
@tracer.capture_method
@fetch_user_id(router)
def list_agent_aliases(user_id: str, agentId: str) -> Sequence[Mapping]:
    """List all aliases associated with a specific Bedrock agent.

    Args:
        user_id (str): ID of the user making the request
        agentId (str): ID of the Bedrock agent to query aliases for

    Returns:
        Sequence[Mapping]: List of alias details containing:
            - id: Alias ID
            - name: Alias name
            - version: Agent version associated with the alias (DRAFT or version number)

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    logger.info(f"User {user_id} is querying aliases of the Bedrock Agent {agentId}")
    try:
        response = BEDROCK_AGENT_CLIENT.list_agent_aliases(agentId=agentId)
        aliases = []
        for alias_summary in response["agentAliasSummaries"]:
            alias_metadata = BEDROCK_AGENT_CLIENT.get_agent_alias(
                agentId=agentId,
                agentAliasId=alias_summary["agentAliasId"],
            )
            version = (
                alias_metadata["agentAlias"]["agentAliasHistoryEvents"][-1][
                    "routingConfiguration"
                ][0]["agentVersion"]
                if "agentAliasHistoryEvents" in alias_metadata["agentAlias"]
                else "DRAFT"
            )
            aliases.append(
                {
                    "id": alias_summary["agentAliasId"],
                    "name": alias_summary["agentAliasName"],
                    "version": version,
                }
            )
    except ClientError as err:
        logger.exception(err)
        raise

    return aliases
