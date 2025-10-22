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
from typing import TYPE_CHECKING, Optional

import aiohttp
import boto3
import requests
from botocore.exceptions import BotoCoreError
from requests_aws4auth import AWS4Auth

from .types import ChatbotAction, EStreamEvent, Token

if TYPE_CHECKING:
    from logging import Logger as StdLogger

    from .runner import StrandsAgentCaller


class AppSyncClient:
    """
    A client for interacting with AWS AppSync GraphQL APIs.

    This class provides functionality to authenticate and execute GraphQL queries against
    an AppSync API endpoint using AWS IAM authentication. It handles authentication using
    AWS4Auth and supports asynchronous query execution.

    Attributes:
        __connection_timeout__ (int): Timeout in seconds for establishing connection (default: 3)
        __read_timeout__ (int): Timeout in seconds for reading response (default: 30)

    """

    __connection_timeout__ = 3
    __read_timeout__ = 30

    def __init__(
        self,
        endpoint: str,
        logger: StdLogger,
        region: Optional[str] = None,
    ):
        """
        Initialize AppSync client.

        Args:
            region (str): AWS region name (e.g., 'us-east-1')
            endpoint (str): AppSync API endpoint URL
        """
        self._region = region if region else os.environ["AWS_REGION"]
        self._endpoint = endpoint
        self._logger = logger
        self._auth = self._get_auth()

    def _get_auth(self) -> AWS4Auth:
        """
        Creates an AWS4Auth client for AppSync authentication.

        Returns:
            AWS4Auth: Authenticated AWS4Auth instance
            None: If authentication fails

        Raises:
            BotoCoreError: When there's an issue with AWS credentials or session
        """
        try:
            session = boto3.Session()
            credentials = session.get_credentials()

            if not credentials:
                raise ValueError("No AWS credentials found")

            auth = AWS4Auth(
                credentials.access_key,
                credentials.secret_key,
                self._region,
                "appsync",
                session_token=credentials.token,
            )

            return auth

        except (BotoCoreError, ValueError) as e:
            self._logger.error(f"Error creating AppSync client: {str(e)}")
            raise

    async def run_query(self, query: str, variables: dict) -> None:
        """
        Execute a GraphQL query against the AppSync API endpoint asynchronously.

        Args:
            query (str): The GraphQL query string to execute
            variables (Dict): Variables to be used in the GraphQL query

        Returns:
            None

        Raises:
            asyncio.TimeoutError: If the request times out
            aiohttp.ClientError: If there is an error making the HTTP request
            aiohttp.ClientResponseError: If the response status is 4xx or 5xx
        """
        try:
            async with aiohttp.ClientSession() as session:
                # Create a proper PreparedRequest for AWS signing
                req = requests.Request(
                    method="POST",
                    url=self._endpoint,
                    json={"query": query, "variables": variables},
                ).prepare()

                self._auth(req)

                headers = {
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    # Merge AWS-signed headers (Authorization, X-Amz-Date, etc.)
                    **dict(req.headers),
                }

                async with session.post(
                    self._endpoint,
                    json={"query": query, "variables": variables},
                    headers=headers,
                    timeout=aiohttp.ClientTimeout(
                        connect=self.__connection_timeout__, total=self.__read_timeout__
                    ),
                ) as response:
                    response.raise_for_status()
                    data = await response.json()
                    self._logger.debug(data)

        except asyncio.TimeoutError:
            self._logger.error("The request timed out")
        except aiohttp.ClientError as e:
            self._logger.error(f"An error occurred: {e}")


async def handle_stream(
    caller: StrandsAgentCaller,
    query: str,
    user_id: str,
    session_id: str,
    appsync_client: AppSyncClient,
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
                        "type": strand_token.flag.value,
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
