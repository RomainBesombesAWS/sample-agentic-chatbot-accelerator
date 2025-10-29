# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from datetime import datetime

from bedrock_agentcore.memory.integrations.strands.config import AgentCoreMemoryConfig
from bedrock_agentcore.memory.integrations.strands.session_manager import (
    AgentCoreMemorySessionManager,
)
from strands import Agent
from strands.hooks.registry import HookRegistry


def create_session_manager(
    memory_id: str, session_id: str, user_id: str, region_name: str
) -> AgentCoreMemorySessionManager:

    # Configure memory
    agentcore_memory_config = AgentCoreMemoryConfig(
        memory_id=memory_id,
        session_id=session_id,
        actor_id=user_id,
    )
    # Create session manager
    session_manager = AgentCoreMemorySessionManager(
        agentcore_memory_config=agentcore_memory_config,
        region_name=region_name,
    )
    return session_manager


def manually_attach_session_manager(
    agent: Agent, session_manager: AgentCoreMemorySessionManager
) -> Agent:
    """Manually attach a session manager to an existing agent."""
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
