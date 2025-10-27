# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import os
from typing import Mapping, Sequence

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.graphql_appsync.router import Router
from genai_core.api_helper.auth import fetch_user_id

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-strandsCfgRoute")
# -------------------------------------------------------------------- #
TABLE = boto3.resource("dynamodb").Table(os.environ["TOOL_REGISTRY_TABLE"])  # type: ignore


# ---- Queries ---- #
@router.resolver(field_name="listAvailableTools")
@tracer.capture_method
@fetch_user_id(router)
def list_tools(user_id: str) -> Sequence[Mapping]:
    logger.info(f"User ID {user_id} is querying available tools")

    response = TABLE.scan(Limit=100)  # assuming no more than 100 tools

    return [
        {
            "name": elem.get("ToolName", ""),
            "description": elem.get("ToolDescription", ""),
            "invokesSubAgent": elem.get("InvokesSubAgent", False),
        }
        for elem in response.get("Items", [])
    ]
