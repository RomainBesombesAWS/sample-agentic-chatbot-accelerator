# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

import os
from typing import TYPE_CHECKING

import boto3
from strands import Agent
from strands.models import BedrockModel

from ...api_helper.agents import get_strands_configuration_impl
from ...bedrock.types import RetrievalConfiguration
from ..tools.factory import create_retrieval_tool
from ..types import RunAgentConfiguration

if TYPE_CHECKING:
    from aws_lambda_powertools import Logger
    from strands.session.s3_session_manager import S3SessionManager

# ------------------------- Environment Variables -------------------- #
AGENT_TABLE_NAME = os.environ["AGENTS_TABLE_NAME"]
# -------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
dynamodb = boto3.resource("dynamodb")
TABLE = dynamodb.Table(AGENT_TABLE_NAME)  # type: ignore
# -------------------------------------------------------------------- #


def create_agent(
    user_id: str,
    cfg: RunAgentConfiguration,
    session_manager: S3SessionManager,
    logger: Logger,
) -> Agent:
    logger.info(f"Orchestrator agent name: {cfg.agentName}")
    logger.info(f"Orchestrator agent version: {cfg.agentVersion}")
    logger.info(
        f"Number of orchestration model configurations: {len(cfg.modelInferenceConfigurations)}"
    )
    logger.info(f"Conversation manager: {cfg.conversationManager.value}")

    # agent_configuration = AgentConfiguration(
    #     instructions="You are a helpful agent that answer to user on AWS related questions.\n"
    #     + "AWS resources are available in a knowledge base to which you have access through a tool.\n"
    #     + "Answer only if you find relevant information in the knowledge base, and clarify to user your role if they are asking about something else.\n"
    #     + "Wrap the final answer inside <final></final> XML tags",
    #     tools=[AgentTool(name="retrieve_from_kb_FWGDYZS2F4", invokesSubAgent=False)],
    #     toolParameters={
    #         "retrieve_from_kb_FWGDYZS2F4": {
    #             "kb_id": "FWGDYZS2F4",
    #             "retrieval_cfg": {"vectorSearchConfiguration": {"numberOfResults": 5}},
    #         }
    #     },
    # )
    agent_configuration = get_strands_configuration_impl(
        TABLE,
        user_id=user_id,
        agent_name=cfg.agentName,
        agent_version=cfg.agentVersion,
        logger=logger,
    )

    # TODO - move the following FOR to a dedicated function in the tool factory
    agent_tools = []
    for tool_name in (elem.name for elem in agent_configuration.tools):
        if tool_name.startswith("retrieve_from_kb"):
            params = agent_configuration.toolParameters[tool_name]

            kb_id = params["kb_id"]
            retrieval_cfg = RetrievalConfiguration.model_validate(
                params["retrieval_cfg"]
            )
            tool = create_retrieval_tool(kb_id=kb_id, cfg=retrieval_cfg)

            agent_tools.append(tool)

        # TODO create other tools here

    orchestrator_model_cfg = cfg.modelInferenceConfigurations["default"]
    model_args = {
        "model_id": orchestrator_model_cfg.modelId,
        # "cache_prompt": "default" if orchestrator_model_id in MODEL_THAT_SUPPORT_CACHING else None,
        "max_tokens": orchestrator_model_cfg.parameters.maxTokens,
        "temperature": orchestrator_model_cfg.parameters.temperature,
        "top_p": orchestrator_model_cfg.parameters.topP,
        "stop_sequences": orchestrator_model_cfg.parameters.stopSequences,
    }
    bedrock_model = BedrockModel(**model_args)

    agent = Agent(
        model=bedrock_model,
        system_prompt=agent_configuration.instructions,
        session_manager=session_manager,
        tools=agent_tools,
        callback_handler=None,
        # trace_attributes=trace_attributes,
        # conversation_manager=None
        # ! we don't need messages because of session_manager - to be checked
    )

    return agent
