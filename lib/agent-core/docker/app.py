# ------------------------------------------------------------------------ #
# Copyright 2026 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import json
import logging
import os
import sys
import uuid
from datetime import datetime, timezone
from typing import AsyncGenerator

from bedrock_agentcore.runtime import BedrockAgentCoreApp, RequestContext
from opentelemetry import baggage
from opentelemetry.context import attach
from src.agentcore_memory import create_session_manager
from src.data_source import parse_configuration
from src.factory import create_agent
from src.mcp_client import MCPClientManager
from src.runner import StrandsAgentCaller
from src.types import ChatbotAction, EStreamEvent, Token
from src.utils import JSONFormatter

handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JSONFormatter())
logger = logging.getLogger("bedrock_agentcore.app")
logger.setLevel(logging.INFO)
logger.addHandler(handler)

app = BedrockAgentCoreApp()

# Global agent variable - initialized once per session
AGENT = None
CURRENT_SESSION_ID: str | None = None
CALLBACKS = None
MCP_CLIENT_MANAGER: MCPClientManager | None = None

MEMORY_ID = os.environ.get("memoryId")
AWS_REGION = os.environ.get("AWS_REGION")


async def _handle_stream(
    caller: StrandsAgentCaller,
    query: str,
    user_id: str,
    session_id: str,
    message_id: str,
    logger: logging.Logger,
) -> AsyncGenerator[dict, None]:
    """Handles streaming responses from Strands Agent.

    Processes streaming responses from Bedrock by collecting tokens, tracking positions,
    and yielding real-time updates and final response data.

    Args:
        caller (StrandsAgentCaller): Agent caller instance for making Bedrock requests
        query (str): User query text to send to Bedrock
        user_id (str): Unique identifier for the requesting user
        session_id (str): Unique identifier for the current chat session
        message_id (str): Unique identifier for the current message
        logger (logging.Logger): Logger instance for debugging and monitoring

    Yields:
        dict: Stream data containing either token updates or final response payload

    Raises:
        AssertionError: If an unknown stream event flag is encountered
    """
    thinking_token_pos = 0
    thinking_tokens: list[Token] = []
    final_token_pos = 0
    run_id = str(uuid.uuid4())
    final_answer = ""
    async for strand_token in caller.invoke_stream(
        user_prompt=query, user_id=user_id, session_id=session_id
    ):
        if strand_token.flag == EStreamEvent.STREAM_COMPLETE:
            final_answer = strand_token.value
            break
        else:
            new_token = Token(
                position=(
                    final_token_pos
                    if strand_token.flag == EStreamEvent.FINAL_RESPONSE_TOKEN
                    else thinking_token_pos
                ),
                value=strand_token.value,
            )

            logger.debug(f"strand token: {strand_token}")
            run_id_prefix = (
                "t" if strand_token.flag == EStreamEvent.THINKING_TOKEN else "f"
            )

            data_to_send = {
                "action": (
                    ChatbotAction.ON_NEW_LLM_TOKEN.value
                    if strand_token.flag == EStreamEvent.FINAL_RESPONSE_TOKEN
                    else ChatbotAction.ON_THINKING_TOKEN.value
                ),
                "userId": user_id,
                "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
                "type": "text",
                "framework": "AGENT_CORE",
                "data": {
                    "sessionId": session_id,
                    "token": {
                        "runId": f"{run_id_prefix}-{run_id}",
                        "sequenceNumber": new_token.position,
                        "value": new_token.value,
                    },
                },
            }

            # send_to_client(data_to_send)
            logger.debug(
                "Sent new token to the client",
                extra={
                    "payload": {
                        "type": strand_token.flag.value,
                        "value": new_token.value,
                        "position": new_token.position,
                    }
                },
            )
            yield data_to_send

            if strand_token.flag == EStreamEvent.THINKING_TOKEN:
                thinking_tokens.append(new_token)
                thinking_token_pos += 1
            elif strand_token.flag == EStreamEvent.FINAL_RESPONSE_TOKEN:
                final_token_pos += 1
            else:
                raise AssertionError(
                    f"Add implementation for flag: {strand_token.flag}"
                )

    rationale = (
        "".join(
            [t.value for t in sorted(thinking_tokens, key=lambda x: x.position)]
        ).strip()
        if final_token_pos
        else ""
    )

    final_answer_data = {
        "content": final_answer,
        "sessionId": session_id,
        "messageId": message_id,
        "type": "text",
    }
    if rationale:
        final_answer_data["rationale"] = rationale
    if CALLBACKS and CALLBACKS.metadata.get("references"):
        final_answer_data["references"] = json.dumps(CALLBACKS.metadata["references"])

    final_answer_payload = {
        "action": ChatbotAction.FINAL_RESPONSE.value,
        "userId": user_id,
        "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
        "type": "text",
        "framework": "AGENT_CORE",
        "data": final_answer_data,
    }

    yield final_answer_payload


@app.entrypoint
async def invoke(payload, context: RequestContext):
    """Process user input and return a response"""
    global AGENT, CURRENT_SESSION_ID, CALLBACKS, MCP_CLIENT_MANAGER

    user_message = payload.get("prompt", "Hello")
    user_id = payload.get("userId")
    message_id = payload.get("messageId")
    session_id = context.session_id

    # Propagate session ID for observability
    ctx = baggage.set_baggage("session.id", session_id)
    attach(ctx)

    # Initialize agent once per session (or if session changes) (should not happen)
    if AGENT is None or CURRENT_SESSION_ID != session_id:
        # initialize a new agent once for each runtime container session.
        # conversation state will be persisted in both local memory
        # and remote agentcore memory. for resumed sessions,
        # AgentCoreMemorySessionManager will rehydrate state from agentcore memory

        # Clean up previous session's MCP connections if session changed (should not happen)
        if MCP_CLIENT_MANAGER and CURRENT_SESSION_ID != session_id:
            MCP_CLIENT_MANAGER.cleanup_connections()

        logger.info(
            "Initializing agent for session",
            extra={
                "context": {
                    "sessionId": session_id,
                    "userId": user_id,
                }
            },
        )

        try:
            configuration = parse_configuration(logger)
            logger.info(f"Agent configuration: {configuration.model_dump_json()}")

            # Init MCP Clients if provided in agent config
            if configuration.mcpServers:
                MCP_CLIENT_MANAGER = MCPClientManager(
                    mcp_servers=configuration.mcpServers, logger=logger
                )
                MCP_CLIENT_MANAGER.init_mcp_clients()

            # Create session manager if memory is enabled
            session_manager = None
            if MEMORY_ID and session_id:
                logger.info(
                    "Creating session manager with AgentCore Memory",
                    extra={"context": {"memoryId": MEMORY_ID}},
                )
                session_manager = create_session_manager(
                    memory_id=MEMORY_ID,
                    session_id=session_id,
                    user_id=user_id,
                    region_name=AWS_REGION,
                )

            AGENT, CALLBACKS = create_agent(
                configuration,
                logger,
                session_id,  # type: ignore
                user_id,
                MCP_CLIENT_MANAGER,
                session_manager,
            )
            CURRENT_SESSION_ID = session_id

        except Exception as err:
            logger.error(
                "Failed to initialize agent", extra={"rawErrorMessage": str(err)}
            )
            if MCP_CLIENT_MANAGER:
                MCP_CLIENT_MANAGER.cleanup_connections()  # cleanup mcp connection if agent creation fails
            raise err

    # Clean up metadata originated by the agent from a previous message in the same session
    if CALLBACKS:
        CALLBACKS.reset_metadata()

    if payload.get("isHeartbeat"):
        logger.info("Exiting function because the payload is only a heartbeat")
        return

    logger.info(
        "Calling agent with user message and context",
        extra={
            "prompt": user_message,
            "context": {"sessionId": context.session_id, "userId": user_id},
        },
    )

    agent_caller = StrandsAgentCaller(logger=logger, agent=AGENT)
    try:
        async for event in _handle_stream(
            agent_caller,
            user_message,
            user_id,
            context.session_id if context.session_id else "",
            message_id,
            logger,
        ):
            if event.get("action") == ChatbotAction.FINAL_RESPONSE.value:
                logger.info(
                    "The agent returned an answer",
                    extra={
                        "result": {
                            "finalAnswerPreview": event.get("data", {}).get(
                                "content", []
                            )[:100]
                            + "...",
                            "thinkingProcess": event.get("data", {}).get("rationale"),
                        }
                    },
                )
                if CALLBACKS and CALLBACKS.metadata:
                    logger.info(
                        "Answer metadata", extra={"toolMetadata": CALLBACKS.metadata}
                    )

            yield event

    except Exception as err:
        logger.error("Failed agent call", extra={"rawErrorMessage": str(err)})
        logger.exception(err)


if __name__ == "__main__":
    app.run()
