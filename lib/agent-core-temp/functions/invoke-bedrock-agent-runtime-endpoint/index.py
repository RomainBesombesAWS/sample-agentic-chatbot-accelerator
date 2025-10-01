# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import json

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.parser import BaseModel, event_parser
from botocore.exceptions import ClientError

# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="logos-invokeAgentCoreRuntimeEndpoint")
tracer = Tracer(service="logos-invokeAgentCoreRuntimeEndpoint")
# ------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
AC_CLIENT = boto3.client("bedrock-agentcore")
# -------------------------------------------------------------------- #


class InputModel(BaseModel):
    prompt: str
    agentRuntimeArn: str
    sessionId: str
    userId: str


@event_parser(model=InputModel)
@tracer.capture_lambda_handler
def handler(event: InputModel, _) -> dict:
    logger.info(
        "Received request to invoke agent hosted on Bedrock AgentCore",
        extra={"event": event.model_dump()},
    )
    payload = json.dumps({"prompt": event.prompt, "userId": event.userId}).encode()

    try:
        response = AC_CLIENT.invoke_agent_runtime(  # type: ignore
            agentRuntimeArn=event.agentRuntimeArn,
            runtimeSessionId=event.sessionId,
            runtimeUserId=event.userId,  # this does not seem to propagate to context
            payload=payload,
            qualifier="DEFAULT",
        )
    except ClientError as err:
        logger.error(
            "Failed to invoke agent with AgentCore Runtime",
            extra={"errorMessage": str(err)},
        )
        return {"statusCode": 400, "error": str(err)}

    response_body = response["response"].read()
    response_data = json.loads(response_body)
    logger.info("The agent returned a response", extra={"response": response_data})

    return {"statusCode": 200, "body": {"response": response_data}}
