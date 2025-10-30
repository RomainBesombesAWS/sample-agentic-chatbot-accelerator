# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from typing import Optional

from bedrock_agentcore.memory.integrations.strands.config import AgentCoreMemoryConfig
from bedrock_agentcore.memory.integrations.strands.session_manager import (
    AgentCoreMemorySessionManager,
)
from strands import Agent
from strands.hooks.registry import HookRegistry


def create_session_manager(
    memory_id: str, session_id: str, user_id: str, region_name: Optional[str]
) -> AgentCoreMemorySessionManager:
    """Create and configure an AgentCore memory session manager.

    Args:
        memory_id (str): Unique identifier for the memory instance
        session_id (str): Unique identifier for the conversation session
        user_id (str): Unique identifier for the user/actor
        region_name (Optional[str]): AWS region name for the session manager

    Returns:
        AgentCoreMemorySessionManager: Configured session manager instance
    """
    agentcore_memory_config = AgentCoreMemoryConfig(
        memory_id=memory_id,
        session_id=session_id,
        actor_id=user_id,
    )

    session_manager = AgentCoreMemorySessionManager(
        agentcore_memory_config=agentcore_memory_config,
        region_name=region_name,
    )
    return session_manager


def manually_attach_session_manager(
    agent: Agent, session_manager: AgentCoreMemorySessionManager
) -> None:
    """Manually attach a session manager to an existing agent.

    Clears existing session state, removes current hooks, and properly
    initializes the agent with the new session manager.

    Args:
        agent (Agent): The Strands Agent instance to attach the session manager to
        session_manager (AgentCoreMemorySessionManager): The session manager to attach
    """
    # Clear session manager state
    session_manager._latest_agent_message.clear()

    # Remove any existing session manager hooks
    agent.hooks = HookRegistry()

    # Set the session manager
    agent._session_manager = session_manager

    # Initialize the agent in the session
    session_manager.initialize(agent)

    # Add the session manager as a hook
    agent.hooks.add_hook(session_manager)
