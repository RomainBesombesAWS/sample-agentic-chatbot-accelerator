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
from src.factory import create_model
from src.runner import StrandsAgentCaller
from src.utils import JSONFormatter
from strands import Agent

handler = logging.StreamHandler(sys.stdout)
handler.setFormatter(JSONFormatter())
logger = logging.getLogger("bedrock_agentcore.app")
logger.setLevel(logging.INFO)
logger.addHandler(handler)

app = BedrockAgentCoreApp()
configuration = parse_configuration(logger)
agent = Agent(
    model=create_model(configuration),
    system_prompt="Your are an useful LLM that explain complex concepts in easy way to 5 years-old audience",
)  # TODO include everything in configuration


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

    agent_caller = StrandsAgentCaller(logger=logger, agent=agent)
    appsync_client = AppSyncClient(endpoint=os.environ["apiEndpoint"], logger=logger)
    try:
        generated_answer, rationale = asyncio.run(
            handle_stream(
                agent_caller,
                user_message,
                "pirrera",  # TODO replace with info from context
                "my-session",  # TODO replace with info from context
                appsync_client,
                logger,
            )
        )
        # ? how to handle the metadata matter ?
        logger.info(
            "The agent returned an answer",
            extra={
                "result": {
                    "finalAnswer": generated_answer,
                    "thinkingProcess": rationale,
                }
            },
        )
    except Exception as err:
        logger.error("Failed agent call", extra={"rawErrorMessage": str(err)})
        logger.exception(err)
    return {"result": generated_answer}


if __name__ == "__main__":
    app.run()
