# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import os
from datetime import datetime

from botocore.client import BaseClient
from dateutil import tz
from strands import tool

from ...bedrock.types import RetrievalConfiguration


class RetrieverTool:
    """
    A tool for retrieving information from an Amazon Bedrock Knowledge Base.

    This class provides functionality to query and retrieve relevant information from a
    specified knowledge base using the Bedrock runtime client.

    Args:
        bedrock_runtime_client (BaseClient): The Bedrock runtime client for making API calls
        bedrock_client (BaseClient): The Bedrock client for accessing KB metadata
        kb_id (str): The ID of the knowledge base to query
        retrieval_cfg (RetrievalConfiguration): Configuration parameters for retrieval

    Attributes:
        retrieve: A decorated function that handles knowledge base queries
    """

    def __init__(
        self,
        bedrock_runtime_client: BaseClient,
        bedrock_client: BaseClient,
        kb_id: str,
        retrieval_cfg: RetrievalConfiguration,
    ):
        self._kb_id = kb_id
        self._cfg = retrieval_cfg
        self._runtime_client = bedrock_runtime_client

        # get KB description
        response = bedrock_client.get_knowledge_base(knowledgeBaseId=self._kb_id)
        kb_description = response["knowledgeBase"]["description"]
        kb_name = response["knowledgeBase"]["name"]

        self.retrieve = tool(
            name=f"retrieve_from_kb_{kb_name}",
            description=f"Retrieves relevant information from a knowledge with the following description: {kb_description}",
        )(self._retrieve_impl)

    def _retrieve_impl(self, query: str) -> dict:
        """
        Retrieves relevant information from a knowledge base using the provided query.

        Args:
            query (str): The text query to search for in the knowledge base

        Returns:
            dict: A dictionary containing the retrieval results from the knowledge base
        """
        payload = {
            "knowledgeBaseId": self._kb_id,
            "retrievalConfiguration": self._cfg.model_dump(exclude_none=True),
            "retrievalQuery": {"text": query},
        }
        response = self._runtime_client.retrieve(**payload)

        data = {"retrievalResults": response.get("retrievalResults")}
        return {"status": "success", "content": [{"json": data}]}


# ------------------------------------------------------------------------ #
# Date tile tool
# ------------------------------------------------------------------------ #
# lib/shared/layers/python-sdk/genai_core/aws_strands/tools/datetime_tool.py


DEFAULT_TIME_ZONE = os.environ.get("DEFAULT_TIME_ZONE", "UTC")


@tool(
    description="Get the current date and time in the specified timezone. Helpful when user refers to relative time (yesterday, today, this year, now, etc.)"
)
def get_current_time(
    timezone: str = DEFAULT_TIME_ZONE, format: str = "%Y-%m-%d %H:%M:%S.%f"
) -> str:
    """
    Tool for the LLM to know what time it is

    Args:
        timezone: The timezone to get the current date and time for (e.g., "UTC", "America/New_York")
        format: Optional format for the date and time (e.g., %Y-%m-%d %H:%M:%S.%f)

    Returns:
        str: Current date-time formatted string
    """
    # Get the current datetime
    now_tz = datetime.now(tz=tz.gettz(timezone))

    # Convert to string
    now_tz_str = now_tz.strftime(format)

    return f"Current date-time is {now_tz_str} in time zone {timezone}, formatted as {format}"


# Example tool
# @tool(description="Get weather forecast for a city")
# def weather_forecast(city: str, days: int = 3) -> str:
#     """Get weather forecast for a city.

#     Args:
#         city: The name of the city
#         days: Number of days for the forecast
#     """
#     return f"It will be sunny in {city} for the next {days} days!"
