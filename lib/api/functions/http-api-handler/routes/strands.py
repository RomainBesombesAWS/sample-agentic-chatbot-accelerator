# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from typing import Mapping, Sequence

from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.graphql_appsync.router import Router
from genai_core.api_helper.auth import fetch_user_id
from genai_core.aws_strands.tools.registry import get_available_tools

# ------------------------- Lambda Powertools ------------------------ #
tracer = Tracer()
router = Router()
logger = Logger(service="graphQL-strandsCfgRoute")
# -------------------------------------------------------------------- #


# ---- Queries ---- #
@router.resolver(field_name="listAvailableTools")
@tracer.capture_method
@fetch_user_id(router)
def list_tools(user_id: str) -> Sequence[Mapping]:
    logger.info(f"User ID {user_id} is querying available tools")
    temp = get_available_tools()
    logger.info(temp)
    return temp
