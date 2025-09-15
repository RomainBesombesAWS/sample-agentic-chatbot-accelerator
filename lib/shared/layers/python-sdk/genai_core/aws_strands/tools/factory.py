# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

import os
from typing import TYPE_CHECKING, Callable, Optional

import boto3
from aws_lambda_powertools import Logger

from ...api_helper.agents import get_strands_configuration_impl
from ...bedrock.types import RetrievalConfiguration
from ..common import create_model
from .as_functions import get_current_time
from .as_objects import InvokeSubAgentTool, RetrieverTool

if TYPE_CHECKING:
    from ..types import ModelConfiguration

# ------------------------- Environment Variables -------------------- #
AGENT_TABLE_NAME = os.environ["AGENTS_TABLE_NAME"]
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_AGENT_CLIENT = boto3.client("bedrock-agent")
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client("bedrock-agent-runtime")

dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(AGENT_TABLE_NAME)  # type: ignore
# -------------------------------------------------------------------- #

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-strands-toolFactory")
# -------------------------------------------------------------------- #

# ------------------------------------------------------------------- #
# ------------------------------------------------------------------- #


class ToolFactory:
    @staticmethod
    def create_retrieval_tool(kb_id: str, cfg: RetrievalConfiguration) -> Callable:
        tool_instance = RetrieverTool(
            bedrock_client=BEDROCK_AGENT_CLIENT,
            bedrock_runtime_client=BEDROCK_AGENT_RUNTIME_CLIENT,
            kb_id=kb_id,
            retrieval_cfg=cfg,
        )

        return tool_instance.tool

    @staticmethod
    def create_get_current_time() -> Callable:
        return get_current_time

    @staticmethod
    def create_invoke_subagent_tool(
        user_id: str,
        agent_name: str,
        agent_version: int,
        orchestrator_cfg: ModelConfiguration,
        model_cfg_as_str: Optional[str] = None,
    ) -> Callable:
        if model_cfg_as_str:
            model_cfg = (
                ModelConfiguration.model_validate_json(model_cfg_as_str)
                if model_cfg_as_str
                else orchestrator_cfg
            )
            model = create_model(model_cfg)
        agent_cfg = get_strands_configuration_impl(
            TABLE,
            user_id=user_id,
            agent_name=agent_name,
            agent_version=agent_version,
            logger=logger,
        )

        tool_instance = InvokeSubAgentTool(
            user_id=user_id,
            name=agent_name,
            cfg=agent_cfg,
            logger=logger,
            model=model,
        )
        return tool_instance.tool
