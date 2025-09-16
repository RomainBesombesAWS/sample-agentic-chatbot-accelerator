# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import os
from datetime import datetime

from dateutil import tz
from strands import tool

from .constants import TOOL_DESCRIPTIONS

DEFAULT_TIME_ZONE = os.environ.get("DEFAULT_TIME_ZONE", "UTC")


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
