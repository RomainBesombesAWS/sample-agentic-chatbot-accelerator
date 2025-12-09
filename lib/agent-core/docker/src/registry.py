# ----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------
from __future__ import annotations

import json
import os
import uuid
from abc import ABC, abstractmethod
from datetime import datetime
from typing import TYPE_CHECKING, Any, Callable, Optional

import boto3
from botocore.exceptions import ClientError
from dateutil import tz
from strands import ToolContext, tool

from .constants import (
    DEFAULT_TIME_ZONE,
    INVOKE_SUBAGENT_PREFIX,
    RETRIEVE_FROM_KB_PREFIX,
    TOOL_DESCRIPTIONS,
)
from .types import RetrievalConfiguration

if TYPE_CHECKING:
    # from logging import Logger

    from botocore.client import BaseClient
    from strands.tools.decorator import DecoratedFunctionTool

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_AGENT_CLIENT = boto3.client(
    "bedrock-agent", region_name=os.environ.get("AWS_REGION")
)
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client(
    "bedrock-agent-runtime", region_name=os.environ.get("AWS_REGION")
)
AC_CLIENT = boto3.client("bedrock-agentcore", region_name=os.environ.get("AWS_REGION"))
ACC_CLIENT = boto3.client(
    "bedrock-agentcore-control", region_name=os.environ.get("AWS_REGION")
)
ACCOUNT_ID = os.environ.get("accountId")
REGION_NAME = os.environ.get("AWS_REGION")


# -------------------------------------------------------------------- #

TOOLS_TABLE = None
if "toolRegistry" in os.environ:
    TOOLS_TABLE = boto3.resource("dynamodb", region_name=os.environ.get("AWS_REGION")).Table(os.environ["toolRegistry"])  # type: ignore
else:
    raise ValueError("toolRegistry environment variable is required")


MCP_SERVER_TABLE = None
if "mcpServerRegistry" in os.environ:
    MCP_SERVER_TABLE = boto3.resource("dynamodb", region_name=os.environ.get("AWS_REGION")).Table(os.environ["mcpServerRegistry"])  # type: ignore
else:
    raise ValueError("mcpServerRegistry environment variable is required")


# -------------------------------------------------------------------- #
## Tool as function definitions ##
# -------------------------------------------------------------------- #
@tool(description=TOOL_DESCRIPTIONS.get("get_current_time"))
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


@tool(description=TOOL_DESCRIPTIONS.get("get_weather_forecast"))
def get_weather_forecast(city: str, days: int = 1) -> str:
    """Get weather forecast for a city.

    Dummy agent for demo purposes only

    Args:
        city: The name of the city
        days: Number of days for the forecast
    """
    return (
        "Tomorrow is going to rain"
        if days == 1
        else "I cannot tell, let's say is going to be sunny"
    )


# -------------------------------------------------------------------- #
## Tool as objects definitions ##
# -------------------------------------------------------------------- #
class AbstractToolObject(ABC):
    """Base class for tool defined as objects that can be used with the strands framework.

    This abstract class provides the basic structure for creating tool objects that can be
    decorated and used within the strands framework, and require some configuration parameters

    Args:
        description (str): A description of what the tool does
        name (str): The name identifier for the tool

    Attributes:
        _tool (DecoratedFunctionTool): The decorated tool implementation
    """

    def __init__(self, description: str, name: str, context: bool = False) -> None:
        self._tool = tool(name=name, description=description, context=context)(
            self._tool_implementation
        )

    def get_tool_description(self) -> str:
        """Gets the description of the tool.

        Returns:
            str: The tool's description or empty string if not set
        """
        return self._tool.tool_spec.get("description", "")

    @property
    def tool(self) -> DecoratedFunctionTool:
        """Gets the decorated tool implementation.

        Returns:
            DecoratedFunctionTool: The decorated tool object
        """
        return self._tool

    @abstractmethod
    def _tool_implementation(self, **kwargs):
        """Abstract method that must be implemented by concrete tool classes.

        This method should contain the actual implementation logic for the tool.
        """
        pass


class RetrieverTool(AbstractToolObject):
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

        super().__init__(
            description=f"Retrieves relevant information from a knowledge with the following description: {kb_description}",
            name=f"{RETRIEVE_FROM_KB_PREFIX}_{kb_name}",
        )

    def _tool_implementation(self, query: str) -> dict:
        """
        Retrieves relevant information from a knowledge base using the provided query.

        Args:
            query (str): The text query to search for in the knowledge base

        Returns:
            dict: A dictionary containing the retrieval results from the knowledge base
        """
        payload = {
            "knowledgeBaseId": self._kb_id,
            "retrievalConfiguration": self._cfg.model_dump(
                mode="json", exclude_none=True
            ),
            "retrievalQuery": {"text": query},
        }
        response = self._runtime_client.retrieve(**payload)

        data = {"retrievalResults": response.get("retrievalResults")}
        return {"status": "success", "content": [{"json": data}]}


class InvokeSubAgentTool(AbstractToolObject):
    """A tool for invoking sub-agents to process specialized tasks.

    This class enables delegation of specific queries to specialized sub-agents hosted on Amazon Bedrock AgentCore.

    Args:
        agent_runtime_arn (str): The ARN of the agent runtime to invoke
        agent_name (str): The name identifier of the sub-agent
        logger (Logger): Logger instance for tracking operations
        agent_role (str): Description of the sub-agent's role and capabilities
        qualifier (str, optional): Agent version qualifier. Defaults to "DEFAULT"

    """

    def __init__(
        self,
        agent_name: str,
        agent_role: str,
        qualifier: str = "DEFAULT",
    ) -> None:
        self._agent_name = agent_name
        self._agent_runtime_arn = self._fetch_agent_runtime()
        if self._agent_runtime_arn is None:
            raise RuntimeError(f"Did not found agent name {agent_name}")
        self._qualifier = qualifier

        super().__init__(
            description=agent_role,
            name=f"{INVOKE_SUBAGENT_PREFIX}_{agent_name}",
            context=True,
        )

    def _fetch_agent_runtime(self) -> Optional[str]:
        """Map agent name to runtime ARN - assume that agent exists!"""
        next_token = None
        agent_runtime_id = None
        while True:
            api_arguments = {"maxResults": 10}
            if next_token:
                api_arguments["nextToken"] = next_token
            response = ACC_CLIENT.list_agent_runtimes(**api_arguments)
            next_token = response.get("nextToken")
            for elem in response.get("agentRuntimes", []):
                if elem["agentRuntimeName"] == self._agent_name:
                    agent_runtime_id = elem["agentRuntimeId"]

            if not next_token or agent_runtime_id:
                break

        return agent_runtime_id

    def _tool_implementation(self, query: str, tool_context: ToolContext) -> str:
        """Invokes a sub-agent to process the given query.

        Args:
            query (str): Stringified JSON that contains the payload specified in the tool description.

        Returns:
            str: The response from the sub-agent, or an error message if the sub-agent fails.

        Raises:
            Exception: If the sub-agent encounters an error during processing.
        """
        user_id = tool_context.invocation_state.get("userId", "default")
        session_id = tool_context.invocation_state.get("sessionId", str(uuid.uuid4()))
        session_id += f"-sa-{self._agent_name}"

        try:
            payload = json.dumps(
                {
                    "prompt": query,
                    "userId": user_id,
                }
            ).encode()

            response = AC_CLIENT.invoke_agent_runtime(
                agentRuntimeArn=self._agent_runtime_arn,
                runtimeSessionId=session_id,
                runtimeUserId=user_id,
                payload=payload,
                qualifier=self._qualifier,
                accountId=ACCOUNT_ID,
            )
            response_body = response["response"].read()
            sub_agent_response = json.loads(response_body)

            # self._logger.info(
            #     f"The tool {self._tool.tool_name} generated a final response",
            #     extra={"agentResponse": sub_agent_response},
            # )
        except ClientError as err:
            # self._logger.error("The subagent failed", extra={"errMessage": str(err)})
            sub_agent_response = f"Error in the sub-agent responsible for {self.get_tool_description()}: {str(err)}"

        return sub_agent_response


## Tool Factory ##


class ToolFactory:
    """Factory class for creating various tool instances.

    All methods return Callable objects that can be used as tools.
    """

    @staticmethod
    def create_retrieval_tool(kb_id: str, cfg: RetrievalConfiguration) -> Callable:
        """Creates a retrieval tool instance for querying knowledge bases.

        Args:
            kb_id (str): The ID of the knowledge base to query.
            cfg (RetrievalConfiguration): Configuration parameters for the retrieval.

        Returns:
            Callable: A callable tool instance that can be used to perform retrievals.
        """
        tool_instance = RetrieverTool(
            bedrock_client=BEDROCK_AGENT_CLIENT,
            bedrock_runtime_client=BEDROCK_AGENT_RUNTIME_CLIENT,
            kb_id=kb_id,
            retrieval_cfg=cfg,
        )

        return tool_instance.tool

    @staticmethod
    def create_get_current_time() -> Callable:
        """Creates a tool instance for getting the current time.

        Returns:
            Callable: A callable tool instance that returns the current time.
        """
        return get_current_time

    @staticmethod
    def create_get_weather_forecast() -> Callable:
        """Creates a tool instance for getting weather forecasts.

        Returns:
            Callable: A callable tool instance that retrieves weather forecast data.
        """
        return get_weather_forecast

    @staticmethod
    def create_invoke_subagent_tool(
        agentName: str, qualifier: str, role: str
    ) -> Callable:
        """Creates a tool instance for invoking a sub-agent.

        Args:
            user_id (str): The ID of the user making the request.
            session_id (str): The session ID where the orchestrator is running
            agentName (str): Name of the sub-agent to invoke.
            qualifier (int): The version of the Bedrock AgentCore Runtime endpoint.
            role (str): Role assigned to the sub-agent, used for tool description

        Returns:
            Callable: A callable tool instance that can invoke the specified sub-agent.
        """
        tool_instance = InvokeSubAgentTool(
            agent_name=agentName,
            agent_role=role,
            qualifier=qualifier,
        )
        return tool_instance.tool


## Build tool registry from DynamoDB
def _load_tools_from_dynamodb() -> dict[str, dict[str, Any]]:
    """Load tools from DynamoDB and map to factory methods."""
    response = TOOLS_TABLE.scan(Limit=100)  # type: ignore
    tools = {}

    # Handle pagination for large tool registries
    while True:
        for item in response.get("Items", []):
            tool_name = item.get("ToolName", "")
            if tool_name in TOOL_FACTORY_MAP:
                tools[tool_name] = {
                    "description": item.get("ToolDescription", ""),
                    "factory": TOOL_FACTORY_MAP[tool_name],
                    "invokes_sub_agent": item.get("InvokesSubAgent", False),
                }

        # Check if there are more items to scan
        if "LastEvaluatedKey" not in response:
            break
        response = TOOLS_TABLE.scan(Limit=100, ExclusiveStartKey=response["LastEvaluatedKey"])  # type: ignore

    # Add special tools
    tools[RETRIEVE_FROM_KB_PREFIX] = {
        "factory": ToolFactory.create_retrieval_tool,
        "include_in_list": False,
    }

    return tools


## Build MCP registry from DynamoDB
def _load_mcps_from_dynamodb() -> dict[str, dict[str, Any]]:
    """Load MCPs from DynamoDB and map to factory methods."""
    response = MCP_SERVER_TABLE.scan(Limit=100)  # type: ignore
    mcp_servers = {}

    # Handle pagination for large tool registries
    while True:
        for item in response.get("Items", []):
            mcp_server_name = item.get("McpServerName", "")
            if REGION_NAME in item.get(
                "McpUrl", ""
            ):  # only use mcp servers deployed in the same region.
                mcp_servers[mcp_server_name] = {
                    "McpUrl": item.get("McpUrl", ""),
                }

        # Check if there are more items to scan
        if "LastEvaluatedKey" not in response:
            break
        response = MCP_SERVER_TABLE.scan(Limit=100, ExclusiveStartKey=response["LastEvaluatedKey"])  # type: ignore

    return mcp_servers


# Tool name to factory mapping
TOOL_FACTORY_MAP = {
    "get_current_time": ToolFactory.create_get_current_time,
    "get_weather_forecast": ToolFactory.create_get_weather_forecast,
    "invoke_subagent": ToolFactory.create_invoke_subagent_tool,
}

# Replace the hardcoded AVAILABLE_TOOLS with:
AVAILABLE_TOOLS: dict[str, dict[str, Any]] = _load_tools_from_dynamodb()
AVAILABLE_MCPS: dict[str, dict[str, Any]] = _load_mcps_from_dynamodb()
