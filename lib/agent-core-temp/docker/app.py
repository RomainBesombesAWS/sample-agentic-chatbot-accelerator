# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import asyncio
import logging
import os
import sys

from bedrock_agentcore.runtime import BedrockAgentCoreApp, RequestContext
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
AGENT, CALLBACKS = create_agent(parse_configuration(logger), logger)


@app.entrypoint
def invoke(payload, context: RequestContext):
    """Process user input and return a response"""
    user_message = payload.get("prompt", "Hello")
    user_id = payload.get("userId")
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
                    "finalAnswer": generated_answer,
                    "thinkingProcess": rationale,
                }
            },
        )
        if CALLBACKS.metadata:
            logger.info("Answer metadata", extra={"toolMetadata": CALLBACKS.metadata})

    except Exception as err:
        logger.error("Failed agent call", extra={"rawErrorMessage": str(err)})
        logger.exception(err)

    # TODO return metadata along with generate answer
    # TODO - think if it is really good spot for reset of metadata
    CALLBACKS.reset_metadata()

    return {"result": generated_answer}


if __name__ == "__main__":
    app.run()
