# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
from __future__ import annotations

from typing import TYPE_CHECKING, Any

from genai_core.aws_strands.types import AgentConfiguration, AgentTool
from genai_core.exceptions import LogosException

if TYPE_CHECKING:
    from aws_lambda_powertools.logging import Logger


def get_strands_configuration_impl(
    table: Any,  # boto3.resources.dynamodb.Table
    user_id: str,
    agent_name: str,
    agent_version: int,
    logger: Logger,
) -> AgentConfiguration:
    """Retrieves agent configuration from DynamoDB table based on agent name and version.

    Args:
        table (Any): DynamoDB table object containing agent configurations
        user_id (str): ID of the user requesting the configuration
        agent_name (str): Name of the agent to retrieve configuration for
        agent_version (int): Version number of the agent configuration
        logger (Logger): Logger object for logging operations

    Returns:
        AgentConfiguration: Configuration object containing agent instructions, tools and parameters

    Raises:
        CustomException: If agent configuration is not found or if user is unauthorized access to private configuration
        Exception: For any other errors during retrieval
    """
    try:
        # Get the configuration from the table based on agentName and agentVersion
        if isinstance(agent_version, str):
            agent_version = int(agent_version)

        logger.info(
            "Querying from DynamoDB table that contains strands agents",
            extra={
                "payload": {
                    "agentName": agent_name,
                    "agentVersion": agent_version,
                }
            },
        )
        response = table.get_item(
            Key={"AgentName": agent_name, "AgentVersion": agent_version}
        )

        # If no agentName and agentVersion combo --> raise error
        if "Item" not in response:
            raise LogosException("Agent configuration not found")

        item = response["Item"]

        # If agentName and agentVersion is there but isPrivate and userId do not match --> raise error
        if item.get("IsPrivate", True) and item.get("CreatedBy") != user_id:
            raise LogosException("Unauthorized access to private agent configuration")

        # Return a JSON dump of the configuration
        config = AgentConfiguration(
            instructions=item["Instructions"],
            tools=[AgentTool(**tool) for tool in item["Tools"]],
            toolParameters=item["ToolsParams"],
        )
        logger.info(
            "Correctly loaded configuration from the DynamoDB table",
            extra={"result": config.model_dump()},
        )

    except Exception as e:
        logger.error(f"Error retrieving agent config: {e}")
        raise e

    return config
