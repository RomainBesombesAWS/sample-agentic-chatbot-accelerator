# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import asyncio
import json
import os
import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING, List, Optional, Tuple

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.batch import (
    BatchProcessor,
    EventType,
    process_partial_response,
)
from aws_lambda_powertools.utilities.parser import BaseModel, parse
from genai_core.api_helper.appsync import AppSyncClient
from genai_core.api_helper.message_handler import send_to_client
from genai_core.api_helper.types import ChatbotAction
from genai_core.aws_strands.agents import StrandsAgentCaller, create_agent
from genai_core.aws_strands.types import EStreamEvent, RunAgentConfiguration
from genai_core.data.dynamo import ChatHistoryHandler
from genai_core.exceptions import LogosException
from genai_core.types import ChatbotMessage, EChatbotMode, EFramework, ERole, Token
from strands.session.s3_session_manager import S3SessionManager

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
    from aws_lambda_powertools.utilities.typing import LambdaContext


# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="logos-strandsInterface")
tracer = Tracer(service="logos-strandsInterface")
processor = BatchProcessor(event_type=EventType.SQS)
# ------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client("bedrock-agent-runtime")
DYNAMO_RESOURCE = boto3.resource("dynamodb")
# ------------------------------------------------------------------- #

# ---------------------- Environment Variables ---------------------- #
SESSION_TABLE = os.environ["SESSIONS_TABLE_NAME"]
ERROR_MESSAGE = os.environ.get(
    "DEFAULT_ERROR_MESSAGE",
    "Something went wrong! Try to initialize a new session and give it another try in a few seconds.",
)
BEDROCK_REGION = os.environ.get("BEDROCK_REGION", os.environ["AWS_REGION"])
ACCOUNT_ID = os.environ["ACCOUNT_ID"]
GRAPHQL_ENDPOINT = os.environ.get("GRAPHQL_ENDPOINT", "undefined")
SESSION_MANAGER_BUCKET = os.environ["SESSION_MANAGER_BUCKET"]
# ------------------------------------------------------------------- #


class CallArguments(BaseModel):
    sessionId: str
    messageId: Optional[str] = None
    text: Optional[str] = None
    inferenceConfig: Optional[str] = None
    inferenceConfigName: Optional[str] = None


class InputModel(BaseModel):
    userId: str
    action: ChatbotAction
    data: CallArguments
    framework: EFramework


@tracer.capture_method
def handle_heartbeat(record: InputModel) -> None:
    send_to_client(
        {
            "type": "text",
            "action": record.action.value,
            "direction": "OUT",
            "userId": record.userId,
            "framework": record.framework.value,
            "data": {
                "sessionId": record.data.sessionId,
            },
        }
    )


@tracer.capture_method
def handle_run(record: InputModel) -> None:
    logger.info(
        "User added a message to a chatbot session",
        extra={
            "event": {
                "user": record.userId,
                "session": record.data.sessionId,
                "prompt": record.data.text,
            }
        },
    )

    if record.data.text is None:
        err_msg = "Run request must contain a prompt"
        logger.error(err_msg)
        raise LogosException(err_msg)

    if record.data.inferenceConfig is None:
        err_msg = "Run request must contain an agent inference configuration"
        logger.error(err_msg)
        raise LogosException(err_msg)

    session_manager = S3SessionManager(
        session_id=record.data.sessionId,
        bucket=SESSION_MANAGER_BUCKET,
        prefix=f"user-{record.userId}",
    )

    logger.info(
        "Loading inference configuration",
        extra={
            "configName": record.data.inferenceConfigName,
            "configValue": json.loads(record.data.inferenceConfig),
        },
    )
    run_agent_cfg = RunAgentConfiguration.model_validate_json(
        record.data.inferenceConfig
    )

    metadata = dict()
    agent = create_agent(
        user_id=record.userId,
        cfg=run_agent_cfg,
        session_manager=session_manager,
        logger=logger,
        metadata=metadata,
    )
    agent_caller = StrandsAgentCaller(logger=logger, agent=agent)

    appsync_client = AppSyncClient(endpoint=GRAPHQL_ENDPOINT, logger=logger)
    generated_answer, rationale = asyncio.run(
        handle_stream(
            agent_caller,
            record.data.text,
            record.userId,
            record.data.sessionId,
            appsync_client,
        )
    )
    logger.info(
        "Agent done running",
        extra={
            "agentResults": {
                "finalAnswer": generated_answer,
                "thinkingProcess": rationale,
                "metadata": metadata,
            }
        },
    )

    # Save to DynamoDB for conversation rendering in the UI
    save_conversation_exchange(
        ai_response=generated_answer,
        record=record,
        rationale=rationale,
        references=metadata.get("references"),
    )

    response_data = {
        "content": generated_answer,
        "sessionId": record.data.sessionId,
        "messageId": record.data.messageId,
        "type": "text",
    }
    # TODO add all the metadata not just the references from KB
    # ? see https://app.asana.com/1/8442528107068/project/1209123769819597/task/1210947208623401
    if metadata.get("references"):
        response_data["references"] = json.dumps(metadata["references"])
    send_to_client(
        {
            "action": ChatbotAction.FINAL_RESPONSE.value,
            "userId": record.userId,
            "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
            "type": "text",
            "framework": EFramework.STRANDS.value,
            "data": response_data,
        }
    )


@tracer.capture_method
async def handle_stream(
    caller: StrandsAgentCaller,
    query: str,
    user_id: str,
    session_id: str,
    appsync_client: AppSyncClient,
) -> Tuple[str, str]:
    """Handles streaming responses from Strands Agent.

    Processes streaming responses from Bedrock by collecting tokens, tracking positions,
    publishing real-time updates to clients via AppSync, and assembling the final response.

    Args:
        caller (StrandsAgentCaller): Agent caller instance for making Bedrock requests
        query (str): User query text to send to Bedrock
        user_id (str): Unique identifier for the requesting user
        session_id (str): Unique identifier for the current chat session
        appsync_client (AppSyncClient): Client for publishing real-time updates to AppSync

    Returns:
        tuple[str, str]: Tuple containing:
            - Complete response text from the agent
            - Thinking process tokens concatenated into a string

    Raises:
        AssertionError: If an unknown stream event flag is encountered
    """
    thinking_token_pos = 0
    thinking_tokens: List[Token] = []
    final_token_pos = 0
    run_id = str(uuid.uuid4())
    final_answer = ""
    async for strand_token in caller.invoke_stream(user_prompt=query):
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
            if strand_token.flag == EStreamEvent.THINKING_TOKEN:
                thinking_tokens.append(new_token)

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
                "framework": EFramework.STRANDS.value,
                "data": {
                    "sessionId": session_id,
                    "token": {
                        "runId": f"{run_id_prefix}-{run_id}",
                        "sequenceNumber": new_token.position,
                        "value": new_token.value,
                    },
                },
            }
            mut = """
mutation Mutation($data: String!, $sessionId: String!, $userId: String!) {
    publishResponse(data: $data, sessionId: $sessionId, userId: $userId) {
        data
        sessionId
        userId
    }
}
"""
            await appsync_client.run_query(
                mut,
                {
                    "sessionId": session_id,
                    "userId": user_id,
                    "data": json.dumps(data_to_send),
                },
            )
            logger.debug(
                "Sent new token to the client",
                extra={
                    "payload": {
                        "type": strand_token.flag,
                        "value": new_token.value,
                        "position": new_token.position,
                    }
                },
            )
            if strand_token.flag == EStreamEvent.FINAL_RESPONSE_TOKEN:
                final_token_pos += 1
            elif strand_token.flag == EStreamEvent.THINKING_TOKEN:
                thinking_token_pos += 1
            else:
                raise AssertionError(
                    f"Add implementation for flag: {strand_token.flag}"
                )

    return final_answer, "".join([t.value for t in thinking_tokens]).strip()


@tracer.capture_method
def save_conversation_exchange(
    ai_response: str,
    record: InputModel,
    rationale: str,
    references: Optional[List],
) -> None:
    if record.data.messageId is None:
        raise AssertionError(
            "Method called from inside handle_run --> messageId cannot be None"
        )

    history_handler = ChatHistoryHandler(
        table_name=SESSION_TABLE,
        session_id=record.data.sessionId,
        user_id=record.userId,
        logger=logger,
    )
    if not record.data.text:
        raise AssertionError("record.data.text cannot be None at this stage")
    user_prompt = ChatbotMessage.init_from_string(
        messageId=record.data.messageId, message=record.data.text
    )
    assistant_response = ChatbotMessage.init_from_string(
        messageId=record.data.messageId, message=ai_response, role=ERole.ASSISTANT
    )
    history_handler.add_message_to_chat(
        message=user_prompt,  # type: ignore
        render=True,
        configuration_name=record.data.inferenceConfigName,
        inference_config_as_str=record.data.inferenceConfig,
        configuration_agent_mode=EChatbotMode.STRANDS_AGENT,
    )
    history_handler.add_message_to_chat(
        message=assistant_response,  # type: ignore
        render=True,
        references=references,
        # TODO refactor to metadata here
        # TODO add rationale here
    )


@tracer.capture_method
def record_handler(record: SQSRecord) -> None:
    """Processes SQS records containing chatbot requests and generates appropriate responses.

    This function handles the main processing logic for incoming SQS messages by:
    1. Parsing the message payload and extracting request details
    2. Determining the type of action requested (RUN or HEARTBEAT)
    3. Calling the appropriate handler function
    4. Sending error responses if needed

    Args:
        record (SQSRecord): The SQS record containing the message payload with chatbot request details

    Returns:
        None: Responses are sent via send_to_client function

    Raises:
        ClientError: If there is an error communicating with AWS services
    """
    payload: str = record.body
    message = json.loads(payload)
    logger.debug("Message in payload successfully parsed.", extra={"message": message})
    logger.debug(message)
    logger.debug(json.loads(message["Message"]))
    detail: InputModel = parse(json.loads(message["Message"]), InputModel)
    logger.info(
        "Message's details successfully parsed.", extra={"messageContent": detail}
    )

    try:
        if detail.action == ChatbotAction.RUN:
            handle_run(detail)
        elif detail.action == ChatbotAction.HEARTBEAT:
            handle_heartbeat(detail)
        else:
            send_to_client(
                {
                    "action": "error",
                    "userId": detail.userId,
                    "timestamp": str(
                        int(round(datetime.now(timezone.utc).timestamp()))
                    ),
                    "type": "text",
                    "framework": EFramework.STRANDS.value,
                    "data": {
                        "content": "Assertion error: unknown action.",
                        "sessionId": detail.data.sessionId,
                        "type": "text",
                    },
                }
            )
    except LogosException as err:
        logger.exception(err)
        err_msg = (
            str(err) if err.get_error_number() in (8, 9, 10, 11) else ERROR_MESSAGE
        )
        err_msg = err_msg.split("]")[-1].strip()
        send_to_client(
            {
                "action": "error",
                "userId": detail.userId,
                "timestamp": str(int(round(datetime.now(timezone.utc).timestamp()))),
                "type": "text",
                "framework": EFramework.STRANDS.value,
                "data": {
                    # We do not send to the client the content of the error as it might contain infrastructure info
                    "content": err_msg,
                    "sessionId": detail.data.sessionId,
                    "type": "text",
                },
            }
        )
    except Exception as err:
        logger.exception(err)
        send_to_client(
            {
                "action": "error",
                "userId": detail.userId,
                "timestamp": str(int(round(datetime.now(timezone.utc).timestamp()))),
                "type": "text",
                "framework": EFramework.STRANDS.value,
                "data": {
                    # We do not send to the client the content of the error as it might contain infrastructure info
                    "content": "An unexpected error has occurred. Please submit an issue to the project maintainers with the Lambda function logs for assistance.",
                    "sessionId": detail.data.sessionId,
                    "type": "text",
                },
            }
        )


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event, context: LambdaContext):
    process_partial_response(
        event=event,
        record_handler=record_handler,
        processor=processor,
        context=context,
    )
