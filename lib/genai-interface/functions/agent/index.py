# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------

from __future__ import annotations

import asyncio
import datetime
import json
import os
import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Optional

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
from genai_core.bedrock.callers import (
    BaseCaller,
    AgentBaseCaller,
    BedrockKnowledgeBaseCaller,
    FormatCitations,
    include_refs_into_answer,
)
from genai_core.bedrock.types import (
    ChatbotMessage,
    Citation,
    EGuardrailAction,
    ERole,
    EStreamEvent,
    AgentInferenceConfiguration,
    KnowledgeBaseInferenceConfiguration,
    Token,
    EChatbotMode,
)
from genai_core.data.dynamo import ChatHistoryHandler
from genai_core.exceptions import InvalidConfiguration, LogosException
from pydantic import ValidationError

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
    from aws_lambda_powertools.utilities.typing import LambdaContext


# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="logos-genAIInterface")
tracer = Tracer(service="logos-genAIInterface")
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
# ------------------------------------------------------------------- #


class CallArguments(BaseModel):
    """Arguments for making a call to the LLM

    Attributes:
        sessionId (str): Unique identifier for the conversation session
        messageId (str): Unique identifier for the message in the context of the conversation session
        text (Optional[str]): The input text to be processed by the LLM, if any
        inferenceConfig (Optional[str]): JSON string containing configuration parameters for model inference
    """

    sessionId: str
    messageId: Optional[str] = None
    text: Optional[str] = None
    inferenceConfigName: Optional[str] = None
    inferenceConfig: Optional[str] = None
    mode: Optional[EChatbotMode] = None


class InputModel(BaseModel):
    """Model representing the input for the Lambda function

    Attributes:
        userId (str): Unique identifier for the user making the request
        action (ChatbotAction): The type of action being requested
        data (CallArguments): Arguments containing session and inference configuration
    """

    userId: str
    action: ChatbotAction
    data: CallArguments


@tracer.capture_method
def handle_heartbeat(record: InputModel) -> None:
    """Handles heartbeat messages from the client to maintain connection status.

    This function processes heartbeat messages and sends a response back to the client
    with the current timestamp and session information.

    Args:
        record (InputModel): The input model containing user ID, action and session data

    Returns:
        None: Sends response to client via send_to_client function
    """
    send_to_client(
        {
            "type": "text",
            "action": record.action.value,
            "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
            "userId": record.userId,
            "data": {
                "sessionId": record.data.sessionId,
            },
        }
    )


@tracer.capture_method
async def handle_stream(
    caller: BaseCaller,
    query: str,
    user_id: str,
    session_id: str,
    appsync_client: AppSyncClient,
) -> tuple[str, list[Citation], list[EGuardrailAction]]:
    """Handles streaming responses from the Bedrock knowledge base.

    This function processes the streaming response from Bedrock by:
    1. Collecting tokens into a list and tracking their positions
    2. Gathering any citations provided in the response
    3. Collecting any guardrail actions triggered
    4. Combining tokens into the final response text
    5. Publishing tokens to AppSync for real-time updates

    Args:
        caller (BaseCaller): The caller object for making Bedrock requests
        query (str): The query text
        user_id (str): ID of the user making the request
        session_id (str): ID of the current chat session
        appsync_client (AppSyncClient): Client for publishing updates to AppSync

    Returns:
        tuple[str, list[Citation], list[EGuardrailAction]]: A tuple containing:
            - The complete response text as a string
            - List of Citation objects from the response
            - List of guardrail actions triggered during generation

    """
    token_pos = 0
    tokens = []
    citations = []
    guardrails = []
    run_id = str(uuid.uuid4())
    for stream_element in caller.invoke_stream(query=query):
        if stream_element == EStreamEvent.STREAM_COMPLETE:
            break

        if isinstance(stream_element, str):
            new_token = Token(position=token_pos, value=stream_element)
            tokens.append(new_token)
            data_to_send = {
                "action": ChatbotAction.ON_NEW_LLM_TOKEN.value,
                "userId": user_id,
                "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
                "type": "text",
                "data": {
                    "sessionId": session_id,
                    "token": {
                        "runId": run_id,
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
                f"Sent token [{new_token.value}] at position [{new_token.position}]"
            )
            token_pos += 1

        if isinstance(stream_element, Citation):
            citations.append(stream_element)

        if isinstance(stream_element, EGuardrailAction):
            guardrails.append(stream_element)

    final_answer = "".join([token.value for token in tokens])

    return final_answer, citations, guardrails


@tracer.capture_method
def handle_run(record: InputModel) -> None:
    """Handles the main chat interaction processing for the chatbot.

    This function manages the complete flow of a chat interaction by:
    1. Loading and managing chat history from DynamoDB
    2. Configuring and initializing the appropriate Bedrock caller (Knowledge Base or Agent)
    3. Streaming the response from Bedrock
    4. Processing citations and references
    5. Updating chat history
    6. Sending the final response to the client

    Args:
        record (InputModel): Input model containing:
            - userId: ID of the user making the request
            - data: CallArguments with session info and inference configuration
            - action: Type of chatbot action being requested

    Returns:
        None: Final response is sent to client via send_to_client function

    Raises:
        InvalidConfiguration: If the provided inference configuration is invalid
        LogosException: If an invalid configuration mode is specified
    """
    logger.info(
        f"User {record.userId} is providing the following input in session {record.data.sessionId}: {record.data.text}"
    )
    logger.debug(record.data)

    history_handler = ChatHistoryHandler(
        table_name=SESSION_TABLE,
        session_id=record.data.sessionId,
        user_id=record.userId,
        logger=logger,
    )

    history = history_handler.load_chat_history()
    bedrock_session_id = history_handler.load_bedrock_session()
    if history:
        logger.info(f"Number of messages in the history = {len(history)}.")
        logger.info(f"Knowledge base session ID = {bedrock_session_id}.")
        logger.debug(json.dumps([elem.model_dump() for elem in history]))
    else:
        logger.info(f"Session {record.data.sessionId} has not history yet.")

    logger.info(record.data.inferenceConfig)

    if record.data.mode is EChatbotMode.KB:
        logger.info(f"Session {record.data.sessionId} is in knowledge base mode")
        try:
            config = KnowledgeBaseInferenceConfiguration.model_validate_json(
                record.data.inferenceConfig
            )
        except ValidationError as err:
            logger.error("Invalid configuration")
            raise InvalidConfiguration() from err
        caller = BedrockKnowledgeBaseCaller(
            client=BEDROCK_AGENT_RUNTIME_CLIENT, logger=logger, config=config
        )
    elif record.data.mode is EChatbotMode.AGENT:
        logger.info(f"Session {record.data.sessionId} is in agent mode")
        try:
            config = AgentInferenceConfiguration.model_validate_json(
                record.data.inferenceConfig
            )
        except ValidationError as err:
            logger.error("Invalid configuration")
            raise InvalidConfiguration() from err
        caller = AgentBaseCaller(
            client=BEDROCK_AGENT_RUNTIME_CLIENT,
            logger=logger,
            config=config,
            userId=record.userId,
        )
    else:
        raise LogosException("Invalid configuration mode")

    if bedrock_session_id:
        caller.session_id = bedrock_session_id

    appsync_client = AppSyncClient(endpoint=GRAPHQL_ENDPOINT, logger=logger)

    generated_answer, citations, guardrails = asyncio.run(
        handle_stream(
            caller,
            record.data.text,
            record.userId,
            record.data.sessionId,
            appsync_client,
        )
    )
    logger.info(f"Guardrail effect: {guardrails}")

    citations_formatted = FormatCitations(citations)
    references = citations_formatted.get_references()
    logger.info(f"Number of references = {len(references)}")
    fmt_citations = citations_formatted.get_formatted_citations()

    logger.info(f"Generated answer before pop-in: {generated_answer}")
    generated_answer = include_refs_into_answer(fmt_citations, generated_answer).strip()
    logger.info(f"Generated answer after pop-in: {generated_answer}")

    logger.info(f"Knowledge base session: {caller.session_id}")

    user_prompt = ChatbotMessage.init_from_string(
        messageId=record.data.messageId, message=record.data.text
    )
    history_handler.add_message_to_chat(
        message=user_prompt,
        render=True,
        bedrock_session_id=caller.session_id,
        configuration_name=record.data.inferenceConfigName,
        inference_config_as_str=record.data.inferenceConfig,
        configuration_agent_mode=record.data.mode == EChatbotMode.AGENT,
    )
    assistant_response = ChatbotMessage.init_from_string(
        messageId=record.data.messageId, message=generated_answer, role=ERole.ASSISTANT
    )
    history_handler.add_message_to_chat(
        message=assistant_response,
        render=True,
        references=references,
        inferenceConfig=config.model_dump(mode="json", exclude_none=True),
    )

    logger.debug(generated_answer)
    logger.debug(references)
    logger.debug(fmt_citations)
    data_to_send = {
        "action": ChatbotAction.FINAL_RESPONSE.value,
        "userId": record.userId,
        "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
        "type": "text",
        "data": {
            "content": generated_answer,
            "sessionId": record.data.sessionId,
            "messageId": record.data.messageId,
            "type": "text",
            "references": json.dumps(references),
            "citations": json.dumps(fmt_citations),
        },
    }
    send_to_client(data_to_send)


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
    logger.info("Message in payload successfully parsed.")
    logger.debug(message)
    logger.debug(json.loads(message["Message"]))
    detail: InputModel = parse(json.loads(message["Message"]), InputModel)
    logger.info("Message's details successfully parsed.")
    logger.debug(detail)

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
