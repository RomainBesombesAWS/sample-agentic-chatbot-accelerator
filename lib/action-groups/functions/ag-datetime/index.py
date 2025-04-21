# ----------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
#
# ----------------------------------------------------------------------- #
import os
from datetime import datetime
from dateutil import tz


import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.typing import LambdaContext

# ------------------------- Lambda Powertools ------------------------ #
logger = Logger(service="Logos-actionGroups-dateTime")
tracer = Tracer(service="Logos-actionGroups-dateTime")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables -------------------- #
DEFAULT_TIME_ZONE = os.environ.get("DEFAULT_TIME_ZONE", "UTC")
# -------------------------------------------------------------------- #


@tracer.capture_method
def extract_parameter(parameters, name, param_type="string", default=None):
    """Extract a parameter value with validation."""
    matches = [p for p in parameters if p["name"] == name and p["type"] == param_type]
    if not default and not matches:
        raise ValueError(f"Expected {name} parameter of type {param_type}")
    if default and not matches:
        return default
    if matches and len(matches) > 1:
        raise ValueError(f"Expected exactly one {name} parameter of type {param_type}")
    return matches[0]["value"].strip()


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event, context: LambdaContext):
    logger.debug(f"event: { event }")

    agent = event["agent"]
    actionGroup = event["actionGroup"]
    function = event["function"]
    session_attributes = event["sessionAttributes"]
    prompt_session_attributes = event["promptSessionAttributes"]
    parameters = event.get("parameters", [])

    response_text = ""

    if function == "getCurrentTime":
        dt_format = extract_parameter(
            parameters, "format", default="%Y-%m-%d %H:%M:%S.%f"
        )
        dt_timezone = extract_parameter(
            parameters, "timezone", default=DEFAULT_TIME_ZONE
        )

        # Get the current datetime
        now_tz = datetime.now(tz=tz.gettz(dt_timezone))

        # Convert to string
        now_tz_str = now_tz.strftime(dt_format)

        # create return body
        response_text = f"Current date-time is {now_tz_str} in time zone {dt_timezone}, formatted as {dt_format}"
        logger.debug(f"response text : {response_text}")
    else:
        raise ValueError(f"Unknown function {function}")

    if response_text:
        response_body = {"TEXT": {"body": response_text}}
    else:
        response_body = {"TEXT": {"body": f"I fount no information"}}

    function_response = {
        "actionGroup": event["actionGroup"],
        "function": event["function"],
        "functionResponse": {"responseBody": response_body},
    }

    session_attributes = event["sessionAttributes"]
    prompt_session_attributes = event["promptSessionAttributes"]

    action_response = {
        "messageVersion": "1.0",
        "response": function_response,
        "sessionAttributes": session_attributes,
        "promptSessionAttributes": prompt_session_attributes,
    }

    logger.debug(f"action response = {action_response}")

    return action_response
