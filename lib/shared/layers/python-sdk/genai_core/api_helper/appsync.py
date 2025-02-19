# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

import os
from typing import TYPE_CHECKING, Dict, Optional, Union

import boto3
import requests
from botocore.exceptions import BotoCoreError
from requests.exceptions import RequestException, Timeout
from requests_aws4auth import AWS4Auth

if TYPE_CHECKING:
    from logging import Logger as StdLogger

    from aws_lambda_powertools import Logger as PowertoolsLogger


class AppSyncClient:
    """
    A client for interacting with AWS AppSync GraphQL APIs.

    This class provides functionality to authenticate and execute GraphQL queries against
    an AppSync API endpoint using AWS IAM authentication.

    Attributes:
        __connection_timeout__ (int): Timeout in seconds for establishing connection
        __read_timeout__ (int): Timeout in seconds for reading response

    Example:
        client = AppSyncClient(
            endpoint="https://example.appsync-api.region.amazonaws.com/graphql",
            logger=logger,
            region="us-east-1"
        )
        client.run_query(query="...", variables={})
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

    def run_query(self, query: str, variables: Dict) -> None:
        """
        Execute a GraphQL query against the AppSync API endpoint.

        Args:
            query (str): The GraphQL query string to execute
            variables (Dict): Variables to be used in the GraphQL query

        Returns:
            None

        Raises:
            Timeout: If the request times out
            RequestException: If there is an error making the HTTP request
        """
        try:
            response = requests.post(
                self._endpoint,
                json={"query": query, "variables": variables},
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                auth=self._auth,
                timeout=(self.__connection_timeout__, self.__read_timeout__),
            )

            # Check if the request was successful
            response.raise_for_status()

            # Parse the response
            data = response.json()

            self._logger.info(data)

        except Timeout:
            self._logger.error("The request timed out")
        except RequestException as e:
            self._logger.error(f"An error occurred: {e}")
