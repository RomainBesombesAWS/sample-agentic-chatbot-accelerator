# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from typing import Callable

import boto3

from ...bedrock.types import RetrievalConfiguration
from .as_functions import get_current_time
from .as_objects import RetrieverTool

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_AGENT_CLIENT = boto3.client("bedrock-agent")
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client("bedrock-agent-runtime")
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
