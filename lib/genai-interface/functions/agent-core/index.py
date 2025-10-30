# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Optional, Tuple

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.batch import (
    BatchProcessor,
    EventType,
    process_partial_response,
)
from aws_lambda_powertools.utilities.parser import BaseModel, parse
from botocore.exceptions import ClientError
from genai_core.api_helper.message_handler import send_to_client
from genai_core.api_helper.types import ChatbotAction
from genai_core.data.dynamo import ChatHistoryHandler
from genai_core.exceptions import LogosException
from genai_core.types import ChatbotMessage, EFramework, ERole

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
    from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="logos-agentCoreInterface")
tracer = Tracer(service="logos-agentCoreInterface")
processor = BatchProcessor(event_type=EventType.SQS)
# ------------------------------------------------------------------- #

# ---------------------- Environment Variables ---------------------- #
SESSION_TABLE = os.environ["SESSIONS_TABLE_NAME"]
ERROR_MESSAGE = os.environ.get(
    "DEFAULT_ERROR_MESSAGE",
    "Something went wrong! Try to initialize a new session and give it another try in a few seconds.",
)
ACCOUNT_ID = os.environ["ACCOUNT_ID"]
# ------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS ---------------------------- #
AC_CLIENT = boto3.client("bedrock-agentcore")
ACR_CLIENT = boto3.client("bedrock-agentcore-control")
# -------------------------------------------------------------------- #


class CallArguments(BaseModel):
    sessionId: str
    messageId: Optional[str] = None
    text: Optional[str] = None
    agentRuntimeId: Optional[str] = None
    qualifier: Optional[str] = None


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
    if record.data.text is None:
        err_msg = "Run request must contain a prompt"
        logger.error(err_msg)
        raise LogosException(err_msg)

    if record.data.agentRuntimeId is None:
        err_msg = "Run request must contain the runtime ID of the agent to be used"
        logger.error(err_msg)
        raise LogosException(err_msg)

    if record.data.qualifier is None:
        err_msg = "Run request must contain the name of the endpoint to be used"
        logger.error(err_msg)
        raise LogosException(err_msg)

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

    runtime_version = ACR_CLIENT.get_agent_runtime_endpoint(
        agentRuntimeId=record.data.agentRuntimeId,
        endpointName=record.data.qualifier,
    ).get("liveVersion", "??")

    logger.info(
        "Agent Configuration",
        extra={
            "agentConfig": {
                "runtimeId": record.data.agentRuntimeId,
                "runtimeVersion": runtime_version,
                "qualifier": record.data.qualifier,
            }
        },
    )
    try:
        payload = json.dumps(
            {
                "prompt": record.data.text,
                "userId": record.userId,
                "messageId": record.data.messageId,
            }
        ).encode()

        response = AC_CLIENT.invoke_agent_runtime(  # type: ignore
            agentRuntimeArn=record.data.agentRuntimeId,
            runtimeSessionId=record.data.sessionId,
            runtimeUserId=record.userId,  # this does not seem to propagate to context
            payload=payload,
            qualifier=record.data.qualifier,
            accountId=ACCOUNT_ID,
        )

        buffer = ""
        response_data = dict()
        for chunk in response.get("response", []):
            decoded_chunk = buffer + chunk.decode("utf-8")
            events, buffer = parse_sse_events(decoded_chunk)
            for event in events:
                if event.get("action") == "final_response":
                    response_data = event.get("data", {})
                    logger.info(
                        "The agent returned a final response", extra={"event": event}
                    )
                else:
                    logger.debug("Parsed event", extra={"event": event})
                send_to_client(event)
    except ClientError as err:
        err_msg = "Failed to invoke agent with AgentCore Runtime"
        logger.error(
            err_msg,
            extra={"errorMessage": str(err)},
        )
        raise LogosException(err_msg) from err

    save_conversation_exchange(
        record=record,
        ai_response=response_data.get("content", ""),
        rationale=response_data.get("rationale", ""),
        references=response_data.get("references"),
        runtime_id=record.data.agentRuntimeId,
        runtime_version=runtime_version,
        endpoint_name=record.data.qualifier,
    )


@tracer.capture_method
def parse_sse_events(sse_stream: str) -> Tuple[list[dict], str]:
    """
    Parse Server-Sent Events from a data stream and return extracted events with remaining unparsed data.

    Args:
        sse_stream: Raw SSE data string containing 'data: {json}\n' formatted events

    Returns:
        Tuple containing:
        - List of parsed JSON events from complete SSE data lines
        - Remaining unparsed data (incomplete events or non-SSE content)
    """
    parsed_events = []
    unparsed_data = sse_stream

    # Find and process all complete events
    while True:
        event_match = re.search(r"data: ({.*?})\n", unparsed_data)
        if not event_match:
            break
        try:
            parsed_events.append(json.loads(event_match.group(1)))
            # Remove processed event from string
            unparsed_data = (
                unparsed_data[: event_match.start()]
                + unparsed_data[event_match.end() :]
            )
        except json.JSONDecodeError:
            break

    return parsed_events, unparsed_data


@tracer.capture_method
def save_conversation_exchange(
    ai_response: str,
    record: InputModel,
    rationale: str,
    references: Optional[str],
    runtime_id: str,
    runtime_version: str,
    endpoint_name: str,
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
        runtime_id=runtime_id,
        runtime_version=runtime_version,
        endpoint_name=endpoint_name,
    )

    parsed_refs = json.loads(references) if references else None
    history_handler.add_message_to_chat(
        message=assistant_response,  # type: ignore
        render=True,
        references=parsed_refs,
        rationale=rationale,
        # TODO refactor to metadata here
    )


@tracer.capture_method
def record_handler(record: SQSRecord) -> None:
    """_summary_

    Args:
        record (SQSRecord): _description_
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
                    "framework": EFramework.AGENT_CORE.value,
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
                "framework": EFramework.AGENT_CORE.value,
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
                "framework": EFramework.AGENT_CORE.value,
                "data": {
                    # We do not send to the client the content of the error as it might contain infrastructure info
                    "content": ERROR_MESSAGE,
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
