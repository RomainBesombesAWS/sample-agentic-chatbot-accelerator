# ----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------
from typing import Any

from .constants import (
    INVOKE_SUBAGENT_PREFIX,
    RETRIEVE_FROM_KB_PREFIX,
    TOOL_DESCRIPTIONS,
)
from .factory import ToolFactory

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
    INVOKE_SUBAGENT_PREFIX: {
        "factory": ToolFactory.create_invoke_subagent_tool,
        "invokes_sub_agent": True,
        "description": TOOL_DESCRIPTIONS[INVOKE_SUBAGENT_PREFIX],
    },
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
