# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

from typing import TYPE_CHECKING, Callable

from strands.agent.conversation_manager import (
    NullConversationManager,
    SlidingWindowConversationManager,
    SummarizingConversationManager,
)
from strands.models import BedrockModel

from ..bedrock.types import RetrievalConfiguration
from .tools.constants import INVOKE_SUBAGENT_PREFIX, RETRIEVE_FROM_KB_PREFIX
from .types import EConversationManagerType, ModelConfiguration

if TYPE_CHECKING:
    from aws_lambda_powertools import Logger
    from strands.agent.conversation_manager import ConversationManager
    from strands.models import Model

    from .types import AgentConfiguration

# ------------------------- Environment Variables -------------------- #
MODELS_THAT_SUPPORT_CACHING = (
    "us.amazon.nova-micro-v1:0",
    "us.amazon.nova-lite-v1:0",
    "us.amazon.nova-pro-v1:0",
    "us.anthropic.claude-sonnet-4-20250514-v1:0",
    "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
    "us.anthropic.anthropic.claude-3-5-haiku-20241022-v1:0",
)
# -------------------------------------------------------------------- #


def create_conversation_manager(
    manager: EConversationManagerType, logger
) -> ConversationManager:
    """
    Creates and returns a conversation manager instance based on the specified type.


    Args:
        manager (EConversationManagerType): The type of conversation manager to create
        logger: Logger instance for logging warnings

    Returns:
        ConversationManager: An instance of the specified conversation manager type.
        Defaults to SlidingWindowConversationManager if an unexpected type is provided.
    """
    if manager == EConversationManagerType.SLIDING_WINDOW:
        out = SlidingWindowConversationManager()
    elif manager == EConversationManagerType.SUMMARIZING:
        out = SummarizingConversationManager()
    elif manager == EConversationManagerType.NULL:
        out = NullConversationManager()
    else:
        logger.warning(
            f"Unexpected conversation manager {manager}. Defaulting to SLIDING_WINDOW"
        )
        out = SlidingWindowConversationManager()

    return out


def initialize_tools(
    user_id: str,
    session_id: str,
    agent_configuration: AgentConfiguration,
    orchestrator: Model,
    logger: Logger,
) -> list[Callable]:
    """Initialize and configure tools for the agent based on the provided configuration.

    Args:
        user_id (str): The unique identifier for the user.
        agent_configuration (AgentConfiguration): Configuration object containing tool specifications.
        orchestrator (Model): The model instance that the orchestrator uses. By default propagated to sub-agents if any.
        logger (Logger): Logger instance for recording initialization events.

    Returns:
        list[Callable]: A list of initialized tool functions ready to be used by the agent.

    Note:
        The function handles two types of tools:
        1. Knowledge base retrieval tools (prefixed with RETRIEVE_FROM_KB_PREFIX)
        2. Standard tools defined in AVAILABLE_TOOLS
    """
    from .tools.registry import AVAILABLE_TOOLS

    agent_tools = []
    for tool_name in (elem.name for elem in agent_configuration.tools):
        params = agent_configuration.toolParameters[tool_name]
        if tool_name.startswith(RETRIEVE_FROM_KB_PREFIX):
            kb_id = params["kb_id"]
            retrieval_cfg = RetrievalConfiguration.model_validate(
                params["retrieval_cfg"]
            )
            tool_factory = AVAILABLE_TOOLS[RETRIEVE_FROM_KB_PREFIX]["factory"]
            tool = tool_factory(kb_id=kb_id, cfg=retrieval_cfg)

            agent_tools.append(tool)

            logger.info(f"Connected knowledge base {kb_id} to the agent")
        if tool_name in AVAILABLE_TOOLS or tool_name.startswith(INVOKE_SUBAGENT_PREFIX):
            record = (
                AVAILABLE_TOOLS[tool_name]
                if tool_name in AVAILABLE_TOOLS
                else AVAILABLE_TOOLS[INVOKE_SUBAGENT_PREFIX]
            )
            tool_factory = record["factory"]
            logger.info(
                f"Initializing the tool named [{tool_name}]",
                extra={"parameters": agent_configuration.toolParameters.get(tool_name)},
            )
            if record.get("invokes_sub_agent", False):
                logger.info("The tool invokes a sub-agent")
                params["user_id"] = user_id
                params["session_id"] = session_id
                params["orchestrator_model"] = orchestrator
                # TODO - add possibility to specify a different inference configuration than the one used by the orchestrator

            if "invokesSubAgent" in params:
                del params["invokesSubAgent"]
            agent_tools.append(tool_factory(**params))
            logger.info(f"Added tool {tool_name} to the agent")

    return agent_tools


def create_model(cfg: ModelConfiguration) -> BedrockModel:
    """Creates a BedrockModel instance with the specified configuration.

    Args:
        cfg (ModelConfiguration): Configuration object containing model parameters including
            modelId, maxTokens, temperature, topP and stopSequences.

    Returns:
        BedrockModel: Initialized BedrockModel instance with the provided configuration.
            Will enable prompt caching if the model ID is in MODELS_THAT_SUPPORT_CACHING.
    """
    model_args = {
        "model_id": cfg.modelId,
        "cache_prompt": (
            "default" if cfg.modelId in MODELS_THAT_SUPPORT_CACHING else None
        ),
        "max_tokens": cfg.parameters.maxTokens,
        "temperature": cfg.parameters.temperature,
        "top_p": cfg.parameters.topP,
        "stop_sequences": cfg.parameters.stopSequences,
    }
    return BedrockModel(**model_args)
