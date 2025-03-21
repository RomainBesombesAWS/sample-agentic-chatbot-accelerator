# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
import json
import boto3
from typing import Sequence, Mapping
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.appsync import Router
from genai_core.api_helper.auth import fetch_user_id
from botocore.exceptions import ClientError

from genai_core.api_helper.types import KnowledgeBase

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-knowledgeBasesRoute")
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
CLIENT = boto3.client("bedrock-agent")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables ------------------------ #
AWS_REGION = os.environ.get("AWS_DEFAULT_REGION")
AWS_ACCOUNT = boto3.client("sts").get_caller_identity().get("Account")
ENV_PREFIX = os.environ["ENV_PREFIX"]
# ------------------------------------------------------------------------ #


@router.resolver(field_name="listKnowledgeBases")
@tracer.capture_method
@fetch_user_id(router)
def list_knowledge_bases(user_id: str) -> Sequence[Mapping]:
    """List knowledge bases created with Logos in the current environment.

    This function retrieves all knowledge bases from Amazon Bedrock and filters them based on:
    - Active status
    - Stack tag matching 'logos'
    - Environment tag matching ENV_PREFIX
    - Created by CDK or the current user

    Args:
        user_id (str): ID of the current user making the request

    Returns:
        Sequence[Mapping]: List of matching knowledge bases with their details defined according to `KnowledgeBase` interface

    Raises:
        ClientError: If there is an error calling the Bedrock API
    """
    knowledge_bases = []
    logger.info(
        f"Listing Knowledge bases created with Logos in {ENV_PREFIX if ENV_PREFIX else "???"} environment"
    )
    try:
        response = CLIENT.list_knowledge_bases()
        for kb in response.get("knowledgeBaseSummaries", []):
            kb_arn = f"arn:aws:bedrock:{AWS_REGION}:{AWS_ACCOUNT}:knowledge-base/{kb["knowledgeBaseId"]}"
            kb_tags = CLIENT.list_tags_for_resource(resourceArn=kb_arn)

            tags = kb_tags.get("tags", {})
            created_by = tags.get("CreatedBy", "CDK")
            if (
                kb["status"] == "ACTIVE"
                and tags.get("Stack", "missing").lower() == "logos"
                and tags.get("Environment", "missing").lower() == ENV_PREFIX
                and (created_by in ("CDK", user_id))
            ):
                kb_match = KnowledgeBase(
                    name=kb["name"],
                    id=kb["knowledgeBaseId"],
                    arn=kb_arn,
                    description=kb.get("description"),
                )
                logger.info(f"Matching KB created by {created_by}")
                logger.info(kb_match)
                knowledge_bases.append(kb_match.model_dump(exclude_none=True))
    except ClientError as err:
        logger.exception(err)
        raise

    logger.info(f"Found {len(knowledge_bases)} knowledge bases")
    return knowledge_bases


@router.resolver(field_name="listDataSources")
@tracer.capture_method
@fetch_user_id(router)
def list_data_sources(user_id: str, kbId: str) -> Sequence[Mapping]:

    try:
        response = CLIENT.list_data_sources(knowledgeBaseId=kbId)
    except ClientError as err:
        logger.exception(err)
        raise
