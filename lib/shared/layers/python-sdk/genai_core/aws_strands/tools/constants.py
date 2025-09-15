# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
RETRIEVE_FROM_KB_PREFIX = "retrieve_from_kb"
INVOKE_SUBAGENT_PREFIX = "invoke_sub_agent"

TOOL_DESCRIPTIONS = {
    "get_current_time": "Get the current date and time in the specified timezone. Helpful when user refers to relative time (yesterday, today, this year, now, etc.)",
    INVOKE_SUBAGENT_PREFIX: "Invoke a sub-agent to handle specialized tasks or domain-specific queries that require dedicated processing",
}
