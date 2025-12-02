# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

from typing import TYPE_CHECKING

from strands import Agent
from strands.agent.conversation_manager import (
    NullConversationManager,
    SlidingWindowConversationManager,
    SummarizingConversationManager,
)
from strands.experimental.hooks import (
    AfterToolInvocationEvent,
    BeforeToolInvocationEvent,
)
from strands.models import BedrockModel

from .callbacks import AgentCallbacks
from .constants import RETRIEVE_FROM_KB_PREFIX
from .mcp_client import MCPClientManager
from .types import (
    AgentConfiguration,
    EConversationManagerType,
    ModelConfiguration,
    RetrievalConfiguration,
)

if TYPE_CHECKING:
    from logging import Logger

    from strands.agent.conversation_manager import ConversationManager

MODELS_THAT_SUPPORT_CACHING = (
    "us.amazon.nova-micro-v1:0",
    "us.amazon.nova-lite-v1:0",
    "us.amazon.nova-pro-v1:0",
    "us.anthropic.claude-sonnet-4-20250514-v1:0",
    "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
    "us.anthropic.claude-3-5-haiku-20241022-v1:0",
)
MODELS_WITHOUT_TOP_P = {"anthropic.claude-haiku-4-5-20251001-v1:0"}


def create_agent(
    configuration: AgentConfiguration,
    logger: Logger,
    mcp_client_manager: MCPClientManager | None,
    session_manager=None,
) -> tuple[Agent, AgentCallbacks]:
    """Create Strands Agent"""
    model = _create_model(configuration.modelInferenceParameters)

    agent = Agent(
        model=model,
        system_prompt=configuration.instructions,
        tools=_initialize_tools(configuration, mcp_client_manager, logger),
        callback_handler=None,
        conversation_manager=_create_conversation_manager(
            configuration.conversationManager, logger
        ),
        session_manager=session_manager,
    )
    callbacks = AgentCallbacks(logger)

    agent.hooks.add_callback(BeforeToolInvocationEvent, callbacks.log_tool_entries)
    agent.hooks.add_callback(AfterToolInvocationEvent, callbacks.log_tool_results)

    if any([t.startswith(RETRIEVE_FROM_KB_PREFIX) for t in configuration.tools]):
        logger.info(
            "Adding callback to register into metadata the sources retrieved from the Knowledge Base"
        )
        agent.hooks.add_callback(
            AfterToolInvocationEvent, callbacks.retrieve_from_kb_callback
        )

    return agent, callbacks


def _create_model(configuration: ModelConfiguration) -> BedrockModel:
    model_args = {
        "model_id": configuration.modelId,
        # "cache_prompt": (
        #     "default" if configuration.modelId in MODELS_THAT_SUPPORT_CACHING else None
        # ),
        "max_tokens": configuration.parameters.maxTokens,
        "temperature": configuration.parameters.temperature,
        "top_p": configuration.parameters.topP,
        "stop_sequences": configuration.parameters.stopSequences,
    }
    if any(configuration.modelId.endswith(model) for model in MODELS_WITHOUT_TOP_P):
        del model_args["top_p"]

    return BedrockModel(**model_args)


def _create_conversation_manager(
    manager: EConversationManagerType, logger: Logger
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


def _initialize_custom_tools(agent_configuration: AgentConfiguration, logger: Logger):
    from .constants import INVOKE_SUBAGENT_PREFIX, RETRIEVE_FROM_KB_PREFIX
    from .registry import AVAILABLE_TOOLS

    agent_tools = []
    for tool_name in agent_configuration.tools:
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

            if "invokesSubAgent" in params:
                del params["invokesSubAgent"]
            agent_tools.append(tool_factory(**params))
            logger.info(f"Added tool {tool_name} to the agent")

    return agent_tools


def _initialize_tools(
    agent_configuration: AgentConfiguration,
    mcp_client_manager: MCPClientManager,
    logger: Logger,
):
    """
    Initialize tools from the agent configuration.
    Creates a unified list that combines MCP tools + custom local tools

    Args:
        agent_configuration (AgentConfiguration): The configuration for the agent.
        logger: Logger instance for logging warnings
    """

    mcp_tools = []
    if mcp_client_manager:
        mcp_tools = mcp_client_manager.load_mcp_tools()

    custom_tools = _initialize_custom_tools(agent_configuration, logger)

    logger.info(
        f"Found {len(mcp_tools)} MCP tools and {len(custom_tools)} custom tools."
    )

    return mcp_tools + custom_tools
