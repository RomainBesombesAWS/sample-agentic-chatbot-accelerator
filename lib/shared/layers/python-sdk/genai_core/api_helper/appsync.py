# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import asyncio
import os
from typing import TYPE_CHECKING, Dict, Optional, Union

import aiohttp
import boto3
import requests
from botocore.exceptions import BotoCoreError
from requests_aws4auth import AWS4Auth

if TYPE_CHECKING:
    from logging import Logger as StdLogger

    from aws_lambda_powertools import Logger as PowertoolsLogger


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
        logger: Union[StdLogger, PowertoolsLogger],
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

    def _get_auth(self) -> Optional[AWS4Auth]:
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
            # Log the error here if you have a logger configured
            print(f"Error creating AppSync client: {str(e)}")
            return None

    async def run_query(self, query: str, variables: Dict) -> None:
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
