# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from __future__ import annotations

import os
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

from botocore.client import BaseClient
from strands import Agent, tool
from strands.session.s3_session_manager import S3SessionManager

from ...bedrock.types import RetrievalConfiguration
from ..common import initialize_tools
from ..tools.constants import INVOKE_SUBAGENT_PREFIX, RETRIEVE_FROM_KB_PREFIX
from ..types import AgentConfiguration

if TYPE_CHECKING:
    from aws_lambda_powertools import Logger
    from strands.models import Model
    from strands.tools.decorator import DecoratedFunctionTool


# ------------------------------------------------------------------------ #
# ------------------------------------------------------------------------ #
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


# ------------------------------------------------------------------------ #
# ------------------------------------------------------------------------ #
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


# ------------------------------------------------------------------------ #
# ------------------------------------------------------------------------ #
class InvokeSubAgentTool(AbstractToolObject):
    """A tool for invoking sub-agents to process specialized tasks.

    This class provides functionality to create and invoke sub-agents that can handle specific
    types of queries based on their configured roles and tools.

    Args:
        user_id (str): The ID of the user making the request
        name (str): The name identifier for this sub-agent tool
        cfg (AgentConfiguration): Configuration parameters for the sub-agent
        agent_role (str): The role/purpose of this sub-agent
        model (Model): The model to be used by the sub-agent
        logger (Logger): Logger instance for tracking sub-agent activity

    Attributes:
        _logger (Logger): Logger instance for the sub-agent
        _agent (Agent): The configured sub-agent instance
    """

    def __init__(
        self,
        user_id: str,
        session_id: str,
        name: str,
        cfg: AgentConfiguration,
        agent_role: str,
        model: Model,
        logger: Logger,
    ) -> None:
        self._logger = logger

        session_manager = S3SessionManager(
            session_id=f"{session_id}-subagent-{name}",
            bucket=os.environ["SESSION_MANAGER_BUCKET"],
            prefix=f"user-{user_id}",
        )

        self._agent = Agent(
            name=name,
            model=model,
            system_prompt=cfg.instructions,
            tools=initialize_tools(
                user_id=user_id,
                session_id=session_id,
                agent_configuration=cfg,
                logger=self._logger,
                orchestrator=model,
            ),
            callback_handler=None,
            session_manager=session_manager,
            # TODO - activate tracing --> trace_attributes=trace_attributes,
        )

        super().__init__(
            description=agent_role,
            name=f"{INVOKE_SUBAGENT_PREFIX}_{name}",
        )

    def _tool_implementation(self, query: str) -> str:
        """Invokes a sub-agent to process the given query.

        Args:
            query (str): Stringified JSON that contains the payload specified in the tool description.

        Returns:
            str: The response from the sub-agent, or an error message if the sub-agent fails.

        Raises:
            Exception: If the sub-agent encounters an error during processing.
        """
        try:
            sub_agent_response = str(self._agent(query))
            self._logger.info(
                f"The tool {self._tool.tool_name} generated a final response",
                extra={"agentResponse": sub_agent_response},
            )
        except Exception as err:
            self._logger.error("The subagent failed", extra={"errMessage": str(err)})
            sub_agent_response = f"Error in the sub-agent responsible for {self.get_tool_description()}: {str(err)}"

        return sub_agent_response
