# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

import os
from typing import TYPE_CHECKING, Callable

import boto3
from strands import Agent
from strands.agent.conversation_manager import (
    NullConversationManager,
    SlidingWindowConversationManager,
    SummarizingConversationManager,
)
from strands.experimental.hooks import AfterToolInvocationEvent
from strands.models import BedrockModel

from ...api_helper.agents import get_strands_configuration_impl
from ...bedrock.callers import FormatCitations
from ...bedrock.types import Citation, RetrievalConfiguration, RetrievedReference
from ..tools.registry import AVAILABLE_TOOLS
from ..types import EConversationManagerType, RunAgentConfiguration

if TYPE_CHECKING:
    from aws_lambda_powertools import Logger
    from strands.agent.conversation_manager import ConversationManager
    from strands.session.s3_session_manager import S3SessionManager

    from ..types import AgentConfiguration

# ------------------------- Environment Variables -------------------- #
AGENT_TABLE_NAME = os.environ["AGENTS_TABLE_NAME"]
MODELS_THAT_SUPPORT_CACHING = (
    "us.amazon.nova-micro-v1:0",
    "us.amazon.nova-lite-v1:0",
    "us.amazon.nova-pro-v1:0",
    "us.anthropic.claude-sonnet-4-20250514-v1:0",
    "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
    "us.anthropic.claude-3-5-sonnet-20241022-v2:0",
    "us.anthropic.anthropic.claude-3-5-haiku-20241022-v1:0",
)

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

    # TODO - move the following FOR to a dedicated function in the tool factory

    orchestrator_model_cfg = cfg.modelInferenceConfigurations["default"]
    model_args = {
        "model_id": orchestrator_model_cfg.modelId,
        "cache_prompt": (
            "default"
            if orchestrator_model_cfg.modelId in MODELS_THAT_SUPPORT_CACHING
            else None
        ),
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
        tools=_initialize_tools(agent_configuration, logger),
        callback_handler=None,
        conversation_manager=_create_conversation_manager(
            cfg.conversationManager, logger
        ),
        # trace_attributes=trace_attributes,
    )

    # adding callback here
    def my_callback(event: AfterToolInvocationEvent) -> None:
        if event.selected_tool and event.selected_tool.tool_name.startswith(
            "retrieve_from_kb"
        ):
            logger.debug(f"Event result: {event.result}")
            sources = event.result.get("content", [{}])[0].get("json", {}).get("retrievalResults", [])  # type: ignore
            if not sources:
                logger.warning("No sources found")
                return
            logger.debug(f"First source: {sources[0]}")
            citations = Citation(
                retrievedReferences=[
                    RetrievedReference.model_validate(s) for s in sources
                ]
            )
            formatter = FormatCitations([citations])
            refs = formatter.get_references()
            logger.debug(f"References: {refs}")
            if "references" in metadata:
                metadata["references"].append(refs)
            else:
                metadata["references"] = refs

    agent.hooks.add_callback(AfterToolInvocationEvent, my_callback)

    return agent


def _create_conversation_manager(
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
    # TODO - set conversation manager parameters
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


def _initialize_tools(
    agent_configuration: AgentConfiguration, logger: Logger
) -> list[Callable]:
    agent_tools = []
    for tool_name in (elem.name for elem in agent_configuration.tools):
        params = agent_configuration.toolParameters[tool_name]
        if tool_name.startswith("retrieve_from_kb"):
            kb_id = params["kb_id"]
            retrieval_cfg = RetrievalConfiguration.model_validate(
                params["retrieval_cfg"]
            )
            tool_factory = AVAILABLE_TOOLS["retrieve_from_kb"]["factory"]
            tool = tool_factory(kb_id=kb_id, cfg=retrieval_cfg)

            agent_tools.append(tool)

            logger.info(f"Connected knowledge base {kb_id} to the agent")
        if tool_name in AVAILABLE_TOOLS:
            record = AVAILABLE_TOOLS[tool_name]
            tool_factory = record["factory"]
            logger.info(
                f"Initializing the tool named [{tool_name}]",
                extra={"parameters": agent_configuration.toolParameters.get(tool_name)},
            )

            agent_tools.append(tool_factory(**params))
            logger.info(f"Added tool {tool_name} to the agent")

    return agent_tools
