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


@router.resolver(field_name="listAgentKnowledgeBases")
@tracer.capture_method
@fetch_user_id(router)
def list_agent_knowledge_bases(
    user_id: str, agentId: str, agentVersion: str
) -> Sequence[Mapping]:
    """List all knowledge bases associated with a specific Bedrock agent version.

    Args:
        user_id (str): ID of the user making the request
        agentId (str): ID of the Bedrock agent to query knowledge bases for
        agentVersion (str): Version of the agent to query knowledge bases for

    Returns:
        Sequence[Mapping]: List of knowledge base details containing:
            - id: Knowledge base ID
            - name: Knowledge base name
            - arn: Knowledge base ARN
            - owner: Owner of the knowledge base (from CreatedBy tag, defaults to "Admin")
            - description: Knowledge base description (optional)

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    logger.info(
        f"User {user_id} is querying knowledge bases associated with the of the Bedrock Agent {agentId} version {agentVersion}"
    )
    kbs = []
    try:
        response = BEDROCK_AGENT_CLIENT.list_agent_knowledge_bases(
            agentId=agentId,
            agentVersion=agentVersion,
        )
        for summary in response.get("agentKnowledgeBaseSummaries", []):
            kb_id = summary.get("knowledgeBaseId")
            kb_properties = BEDROCK_AGENT_CLIENT.get_knowledge_base(
                knowledgeBaseId=kb_id
            )["knowledgeBase"]
            kb_arn = kb_properties.get("knowledgeBaseArn")
            kb_name = kb_properties.get("name")
            kb_description = kb_properties.get("description")
            kb_tags = BEDROCK_AGENT_CLIENT.list_tags_for_resource(resourceArn=kb_arn)
            tags = kb_tags.get("tags", {})
            created_by = tags.get("CreatedBy", "Admin")

            kb_data = {"id": kb_id, "name": kb_name, "arn": kb_arn, "owner": created_by}
            if kb_description:
                kb_data["description"] = kb_description

            kbs.append(kb_data)

    except ClientError as err:
        logger.exception(err)
        raise

    return kbs
