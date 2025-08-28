# ----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------
from typing import Any, Dict, List

from .definitions import get_current_time  # , weather_forecast

AVAILABLE_TOOLS: Dict[str, Dict[str, Any]] = {
    "get_current_time": {
        "description": get_current_time.tool_spec.get("description", "???"),
        "function": get_current_time,
        "invokes_sub_agent": False,
    },
    # "weather_forecast": {
    #     "description": weather_forecast.tool_spec.get("description", "???"),
    #     "function": weather_forecast,
    #     "invokes_sub_agent": False,
    # },
}


def get_available_tools() -> List[Dict[str, Any]]:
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
    ]
