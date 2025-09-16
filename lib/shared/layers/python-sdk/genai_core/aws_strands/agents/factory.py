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
from strands.experimental.hooks import (
    AfterToolInvocationEvent,
    BeforeToolInvocationEvent,
)

from ...api_helper.agents import get_strands_configuration_impl
from ..common import create_conversation_manager, create_model, initialize_tools
from ..tools.constants import RETRIEVE_FROM_KB_PREFIX
from ..types import RunAgentConfiguration
from .callbacks import AgentCallbacks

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
    metadata: dict,
) -> Agent:
    """
    Creates and configures an Agent instance with the specified parameters.

    The function performs the following steps:
    1. Logs agent configuration details
    2. Retrieves agent configuration from DynamoDB
    3. Sets up agent tools including knowledge base retrieval
    4. Configures the Bedrock model with specified parameters
    5. Creates and returns the Agent instance with all components

    Args:
        user_id (str): The unique identifier for the user
        cfg (RunAgentConfiguration): Configuration object containing agent settings
        session_manager (S3SessionManager): Manager for handling agent session state
        logger (Logger): Logger instance for recording agent operations

    Returns:
        Agent: Configured Agent instance with specified model, tools and conversation manager
    """
    logger.info(
        "Creating an agent",
        extra={
            "agentProps": {
                "name": cfg.agentName,
                "version": cfg.agentVersion,
                "conversationManager": cfg.conversationManager.value,
                # TODO - refactor to have a single one --> if we want to adapt for sub-agent use tools' parameter
                "orchestratingModelCfg": cfg.modelInferenceConfigurations.get(
                    "default"
                ),
            }
        },
    )

    agent_configuration = get_strands_configuration_impl(
        TABLE,
        user_id=user_id,
        agent_name=cfg.agentName,
        agent_version=cfg.agentVersion,
        logger=logger,
    )
    logger.info(
        "Loaded agent's configuration",
        extra={
            "agentCfg": {
                "instructions": agent_configuration.instructions,
                "tools": agent_configuration.tools,
                "toolParameters": agent_configuration.toolParameters,
            }
        },
    )

    orchestrator_model_cfg = cfg.modelInferenceConfigurations["default"]
    bedrock_model = create_model(orchestrator_model_cfg)

    agent = Agent(
        model=bedrock_model,
        system_prompt=agent_configuration.instructions,
        session_manager=session_manager,
        tools=initialize_tools(
            user_id=user_id,
            agent_configuration=agent_configuration,
            logger=logger,
            orchestrator=bedrock_model,
        ),
        callback_handler=None,
        conversation_manager=create_conversation_manager(
            cfg.conversationManager, logger
        ),
        # TODO - activate tracing --> trace_attributes=trace_attributes,
    )

    callbacks = AgentCallbacks(metadata, logger)

    agent.hooks.add_callback(BeforeToolInvocationEvent, callbacks.log_tool_entries)
    if any(
        [t.name.startswith(RETRIEVE_FROM_KB_PREFIX) for t in agent_configuration.tools]
    ):
        logger.info(
            "Adding callback to register into metadata the sources retrieved from the Knowledge Base"
        )
        agent.hooks.add_callback(
            AfterToolInvocationEvent, callbacks.retrieve_from_kb_callback
        )

    return agent
