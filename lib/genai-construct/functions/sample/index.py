"""
Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Shows an example of invocation of a Bedrock model with Converse API from a Lambda function
"""

import datetime
import json
import os
from typing import Mapping

import boto3
from aws_lambda_powertools import Logger
from aws_lambda_powertools.utilities.parser import BaseModel, parse
from genai_core.bedrock.utils import extract_answer_from_response, invoke_bedrock

BEDROCK_CLIENT = boto3.client("bedrock-runtime")
DYNAMO_RESOURCE = boto3.resource("dynamodb")
SYSTEM_PROMPT = """You are an AI assistant that generates bedtime stories for children

Given a topic from the user, your task consist in generating a story on that topic.

The response should only contain the story.
"""
LOGGER = Logger(service="sample-app")
TABLE_NAME = os.environ["TABLE_NAME"]


class InputModel(BaseModel):
    """Input payload of the Lambda function

    Attributes:
        topic (str): the topic of which make a story
        model_id (str): the identifier of the Bedrock model to use
        temperature (float): the value to be used for inference (default to 1.0)
        max_tokens (int): maximum number of tokens in the response (default to 500)
    """

    topic: str
    model_id: str
    temperature: float = 1.0
    max_tokens: int = 1000


def _add_record(topic: str, story: str, model: str, price: float) -> Mapping:
    table = DYNAMO_RESOURCE.Table(TABLE_NAME)
    timestamp = datetime.datetime.now(datetime.UTC).isoformat()
    response = table.put_item(
        Item={
            "topic": topic,
            "model": model,
            "story": story,
            "price": "{:.4f}".format(price),
            "timestamp": timestamp,
        }
    )
    return response


def handler(event: InputModel, context):
    """Body of the sample Lambda function"""

    if "body" in event:
        event = json.loads(event["body"])
    input_model: InputModel = parse(event, model=InputModel)
    LOGGER.info(
        f"Generating a bedtime story on [{input_model.topic}] with model [{input_model.model_id}]"
    )

    bedrock_response = invoke_bedrock(
        BEDROCK_CLIENT,
        system_prompt=SYSTEM_PROMPT,
        inference_parameters={
            "maxTokens": input_model.max_tokens,
            "temperature": input_model.temperature,
        },
        model_id=input_model.model_id,
        messages=[
            {"role": "user", "content": [{"text": input_model.topic}]},
            {
                "role": "assistant",
                "content": [
                    {"text": f"Here is a bedtime story about {input_model.topic}:"}
                ],
            },
        ],
    )
    LOGGER.info("Cost of the story = ${:.4f} ".format(bedrock_response["price"]))
    story = extract_answer_from_response(bedrock_response)
    LOGGER.info(story)

    db_response = _add_record(
        topic=input_model.topic,
        story=story,
        model=input_model.model_id,
        price=bedrock_response["price"],
    )
    LOGGER.info(db_response)

    return {
        "statusCode": 200,
        "body": json.dumps({"story": story, "price": bedrock_response["price"]}),
    }
