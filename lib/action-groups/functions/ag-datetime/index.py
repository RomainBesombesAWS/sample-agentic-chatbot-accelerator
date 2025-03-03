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
logger = Logger(service="Logos-dataProcessing-readTranscribe")
tracer = Tracer(service="Logos-dataProcessing-readTranscribe")
# -------------------------------------------------------------------- #

# ------------------------- Environment Variables -------------------- #
DEFAULT_TIME_ZONE = os.environ["DEFAULT_TIME_ZONE"]
# -------------------------------------------------------------------- #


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
        parameters_dict = {}
        parameters_dict_count = {}
        for p in parameters:
            # p_type = p.get('type',None)
            p_name = p.get("name", None)
            p_value = p.get("value", "")
            parameters_dict[p_name] = p_value
            parameters_dict_count[p_name] = parameters_dict_count.get(p_name, 0) + 1
            if parameters_dict_count[p_name] > 1:
                raise ValueError(
                    f"Found {parameters_dict_count[p_name]} parameter inputs for {p_name}. Should be max 1!"
                )

        dt_format = parameters_dict.get("format", "%Y-%m-%d %H:%M:%S.%f")
        dt_timezone = parameters_dict.get("timezone", "UTC")
        # Get the current datetime
        now_tz = datetime.now(tz=tz.gettz(dt_timezone))

        # Convert to string
        now_tz_str = now_tz.strftime(dt_format)

        # create return body
        response_text = f"Current date-time is {now_tz_str} in time zone {dt_timezone}, formated as {dt_format}"
        logger.debug(f"response text : {response_text}")
    else:
        raise ValueError(f"Unknown funtion {function}")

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
