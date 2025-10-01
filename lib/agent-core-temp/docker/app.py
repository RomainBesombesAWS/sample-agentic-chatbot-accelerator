# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import logging
import sys

from bedrock_agentcore.runtime import BedrockAgentCoreApp
from src.data_source import parse_configuration
from src.factory import create_model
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
def invoke(payload):
    """Process user input and return a response"""
    user_message = payload.get("prompt", "Hello")
    logger.info("Calling agent with user message", extra={"prompt": user_message})
    try:
        result = agent(user_message)
    except Exception as err:
        logger.error("Failed agent call", extra={"rawErrorMessage": str(err)})
        logger.exception(err)
    return {"result": result.message}


if __name__ == "__main__":
    app.run()
