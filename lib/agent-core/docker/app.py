# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import asyncio
import json
import logging
import os
import sys

from bedrock_agentcore.runtime import BedrockAgentCoreApp, RequestContext
from src.agentcore_memory import create_session_manager
from src.api_helper import AppSyncClient, handle_stream
from src.data_source import parse_configuration
from src.factory import create_agent
from src.runner import StrandsAgentCaller
from src.utils import JSONFormatter

handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JSONFormatter())
logger = logging.getLogger("bedrock_agentcore.app")
logger.setLevel(logging.INFO)
logger.addHandler(handler)

app = BedrockAgentCoreApp()

# Global agent variable - initialized once per session
AGENT = None
CURRENT_SESSION_ID = None
CALLBACKS = None

MEMORY_ID = os.environ.get("memoryId")
AWS_REGION = os.environ.get("AWS_REGION")


@app.entrypoint
def invoke(payload, context: RequestContext):
    """Process user input and return a response"""
    global AGENT, CURRENT_SESSION_ID, CALLBACKS

    user_message = payload.get("prompt", "Hello")
    user_id = payload.get("userId")
    message_id = payload.get("messageId")
    session_id = context.session_id

    # Initialize agent once per session (or if session changes) (should not happen)
    if AGENT is None or CURRENT_SESSION_ID != session_id:
        # initialize a new agent once for each runtime container session.
        # conversation state will be persisted in both local memory
        # and remote agentcore memory. for resumed sessions,
        # AgentCoreMemorySessionManager will rehydrate state from agentcore memory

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

            AGENT, CALLBACKS = create_agent(configuration, logger, session_manager)
            CURRENT_SESSION_ID = session_id

        except Exception as err:
            logger.error(
                "Failed to initialize agent", extra={"rawErrorMessage": str(err)}
            )
            raise err

    logger.info(
        "Calling agent with user message and context",
        extra={
            "prompt": user_message,
            "context": {"sessionId": context.session_id, "userId": user_id},
        },
    )

    agent_caller = StrandsAgentCaller(logger=logger, agent=AGENT)
    appsync_client = AppSyncClient(endpoint=os.environ["apiEndpoint"], logger=logger)
    try:
        generated_answer, rationale = asyncio.run(
            handle_stream(
                agent_caller,
                user_message,
                user_id,  # TODO replace with info from context
                context.session_id if context.session_id else "",
                appsync_client,
                logger,
            )
        )
        logger.info(
            "The agent returned an answer",
            extra={
                "result": {
                    "finalAnswerPreview": generated_answer[:100],
                    "thinkingProcess": rationale,
                }
            },
        )
        if CALLBACKS and CALLBACKS.metadata:
            logger.info("Answer metadata", extra={"toolMetadata": CALLBACKS.metadata})

    except Exception as err:
        logger.error("Failed agent call", extra={"rawErrorMessage": str(err)})
        logger.exception(err)

    response_data = {
        "content": generated_answer,
        "sessionId": context.session_id,
        "messageId": message_id,
        "type": "text",
        "rationale": rationale,
    }

    if CALLBACKS and CALLBACKS.metadata.get("references"):
        response_data["references"] = json.dumps(CALLBACKS.metadata["references"])

    # TODO - think if it is really good spot for reset of metadata - potential issue if CALLBACK is shared across sessions
    if CALLBACKS:
        CALLBACKS.reset_metadata()

    return response_data


if __name__ == "__main__":
    app.run()
