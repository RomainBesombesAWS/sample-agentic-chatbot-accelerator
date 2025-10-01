# ----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------
from __future__ import annotations

import os
from abc import ABC, abstractmethod
from datetime import datetime
from typing import TYPE_CHECKING, Any, Callable

import boto3
from dateutil import tz
from strands import tool

from .constants import (  # INVOKE_SUBAGENT_PREFIX,
    DEFAULT_TIME_ZONE,
    RETRIEVE_FROM_KB_PREFIX,
    TOOL_DESCRIPTIONS,
)
from .types import RetrievalConfiguration

if TYPE_CHECKING:
    from botocore.client import BaseClient

    # from strands.models import Model
    from strands.tools.decorator import DecoratedFunctionTool

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_AGENT_CLIENT = boto3.client(
    "bedrock-agent", region_name=os.environ.get("AWS_REGION")
)
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client(
    "bedrock-agent-runtime", region_name=os.environ.get("AWS_REGION")
)
# -------------------------------------------------------------------- #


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

    def __init__(self, description: str, name: str) -> None:
        self._tool = tool(name=name, description=description)(self._tool_implementation)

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
            "retrievalConfiguration": self._cfg.model_dump(exclude_none=True),
            "retrievalQuery": {"text": query},
        }
        response = self._runtime_client.retrieve(**payload)

        data = {"retrievalResults": response.get("retrievalResults")}
        return {"status": "success", "content": [{"json": data}]}


# class InvokeSubAgentTool(AbstractToolObject):
#     """A tool for invoking sub-agents to process specialized tasks.

#     This class provides functionality to create and invoke sub-agents that can handle specific
#     types of queries based on their configured roles and tools.

#     Args:
#         user_id (str): The ID of the user making the request
#         name (str): The name identifier for this sub-agent tool
#         cfg (AgentConfiguration): Configuration parameters for the sub-agent
#         agent_role (str): The role/purpose of this sub-agent
#         model (Model): The model to be used by the sub-agent
#         logger (Logger): Logger instance for tracking sub-agent activity

#     Attributes:
#         _logger (Logger): Logger instance for the sub-agent
#         _agent (Agent): The configured sub-agent instance
#     """

#     def __init__(
#         self,
#         user_id: str,
#         session_id: str,
#         name: str,
#         cfg: AgentConfiguration,
#         agent_role: str,
#         model: Model,
#         logger: Logger,
#     ) -> None:
#         self._logger = logger

#         session_manager = S3SessionManager(
#             session_id=f"{session_id}-subagent-{name}",
#             bucket=os.environ["SESSION_MANAGER_BUCKET"],
#             prefix=f"user-{user_id}",
#         )

#         self._agent = Agent(
#             name=name,
#             model=model,
#             system_prompt=cfg.instructions,
#             tools=initialize_tools(
#                 user_id=user_id,
#                 session_id=session_id,
#                 agent_configuration=cfg,
#                 logger=self._logger,
#                 orchestrator=model,
#             ),
#             callback_handler=None,
#             session_manager=session_manager,
#             # TODO - activate tracing --> trace_attributes=trace_attributes,
#         )

#         super().__init__(
#             description=agent_role,
#             name=f"{INVOKE_SUBAGENT_PREFIX}_{name}",
#         )

#     def _tool_implementation(self, query: str) -> str:
#         """Invokes a sub-agent to process the given query.

#         Args:
#             query (str): Stringified JSON that contains the payload specified in the tool description.

#         Returns:
#             str: The response from the sub-agent, or an error message if the sub-agent fails.

#         Raises:
#             Exception: If the sub-agent encounters an error during processing.
#         """
#         try:
#             sub_agent_response = str(self._agent(query))
#             self._logger.info(
#                 f"The tool {self._tool.tool_name} generated a final response",
#                 extra={"agentResponse": sub_agent_response},
#             )
#         except Exception as err:
#             self._logger.error("The subagent failed", extra={"errMessage": str(err)})
#             sub_agent_response = f"Error in the sub-agent responsible for {self.get_tool_description()}: {str(err)}"

#         return sub_agent_response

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

    # @staticmethod
    # def create_invoke_subagent_tool(
    #     user_id: str,
    #     session_id: str,
    #     orchestrator_model: Model,
    #     agentName: str,
    #     agentVersion: int,
    #     role: str,
    #     modelConfiguration: Optional[str] = None,
    # ) -> Callable:
    #     """Creates a tool instance for invoking a sub-agent.

    #     Args:
    #         user_id (str): The ID of the user making the request.
    #         orchestrator_model (Model): The model instance used by the orchestrator.
    #         agentName (str): Name of the sub-agent to invoke.
    #         agentVersion (int): Version number of the sub-agent.
    #         role (str): Role assigned to the sub-agent.
    #         modelConfiguration (Optional[str], optional): JSON string containing model configuration. Defaults to None.

    #     Returns:
    #         Callable: A callable tool instance that can invoke the specified sub-agent.
    #     """
    #     model = orchestrator_model
    #     if modelConfiguration:
    #         model_cfg = ModelConfiguration.model_validate_json(modelConfiguration)
    #         model = create_model(model_cfg)

    #     agent_cfg = get_strands_configuration_impl(
    #         TABLE,
    #         user_id=user_id,
    #         agent_name=agentName,
    #         agent_version=agentVersion,
    #         logger=logger,
    #     )

    #     tool_instance = InvokeSubAgentTool(
    #         user_id=user_id,
    #         session_id=session_id,
    #         name=agentName,
    #         cfg=agent_cfg,
    #         logger=logger,
    #         model=model,
    #         agent_role=role,
    #     )
    #     return tool_instance.tool


AVAILABLE_TOOLS: dict[str, dict[str, Any]] = {
    "get_current_time": {
        "description": TOOL_DESCRIPTIONS["get_current_time"],
        "factory": ToolFactory.create_get_current_time,
        "invokes_sub_agent": False,
    },
    RETRIEVE_FROM_KB_PREFIX: {
        "factory": ToolFactory.create_retrieval_tool,
        "include_in_list": False,  # exclude because connectors to KBs are managed in a dedicated manner
    },
    # INVOKE_SUBAGENT_PREFIX: {
    #     "factory": ToolFactory.create_invoke_subagent_tool,
    #     "invokes_sub_agent": True,
    #     "description": TOOL_DESCRIPTIONS[INVOKE_SUBAGENT_PREFIX],
    # },
    "get_weather_forecast": {
        "description": TOOL_DESCRIPTIONS["get_weather_forecast"],
        "factory": ToolFactory.create_get_weather_forecast,
        "invokes_sub_agent": False,
    },
}


def get_available_tools() -> list[dict[str, Any]]:
    """
    Returns a list of available tools with their names and descriptions.

    Returns:
        List[Dict[str, Any]]: A list of dictionaries containing tool information.
        Each dictionary has 'name' and 'description' keys.
    """
    return [
        {
            "name": tool,
            "description": AVAILABLE_TOOLS[tool]["description"],
            "invokesSubAgent": AVAILABLE_TOOLS[tool].get("invokes_sub_agent", False),
        }
        for tool in AVAILABLE_TOOLS
        if AVAILABLE_TOOLS[tool].get("include_in_list", True)
    ]
