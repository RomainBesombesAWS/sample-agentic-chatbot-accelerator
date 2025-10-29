# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from typing import TYPE_CHECKING

import boto3

from .types import ChatbotAction, EStreamEvent, Token

if TYPE_CHECKING:
    from logging import Logger as StdLogger

    from .runner import StrandsAgentCaller

SNS_CLIENT = boto3.client("sns", region_name=os.environ.get("AWS_REGION"))


async def handle_stream(
    caller: StrandsAgentCaller,
    query: str,
    user_id: str,
    session_id: str,
    logger: StdLogger,
) -> tuple[str, str]:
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

            send_to_client(data_to_send)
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

    return (
        final_answer,
        rationale,
    )


def send_to_client(detail: dict) -> None:
    """
    Send a message to an SNS topic.

    Args:
        detail (Dict): The message details to be sent. If "direction" is not specified,
                         it will be set to "OUT".

    Returns:
        None
    """
    if not detail.get("direction"):
        detail["direction"] = "OUT"

    SNS_CLIENT.publish(
        TopicArn=os.environ["messageTopicArn"],
        Message=json.dumps(detail),
    )
