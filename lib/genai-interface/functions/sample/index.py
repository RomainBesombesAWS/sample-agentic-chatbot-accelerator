# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement

from __future__ import annotations

import datetime
import json
import os
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Mapping, Optional

import boto3
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.utilities.batch import (
    BatchProcessor,
    EventType,
    process_partial_response,
)
from aws_lambda_powertools.utilities.parser import BaseModel, parse
from botocore.exceptions import ClientError
from genai_core.api_helper.message_handler import send_to_client
from genai_core.api_helper.types import ChatbotAction
from genai_core.bedrock.types import ChatbotMessage, ERole
from genai_core.bedrock.utils import extract_answer_from_response, invoke_bedrock
from genai_core.data.dynamo import ChatHistoryHandler
from pydantic import field_serializer

if TYPE_CHECKING:
    from aws_lambda_powertools.utilities.data_classes.sqs_event import SQSRecord
    from aws_lambda_powertools.utilities.typing import LambdaContext


# ------------------------- Lambda Powertools ----------------------- #
logger = Logger(service="sspack-sampleGenAIApp")
tracer = Tracer(service="sspack-sampleGenAIApp")
processor = BatchProcessor(event_type=EventType.SQS)
# ------------------------------------------------------------------- #

# --------------------------- AWS CLIENTS --------------------------- #
BEDROCK_RUNTIME_CLIENT = boto3.client("bedrock-runtime")
BEDROCK_AGENT_RUNTIME_CLIENT = boto3.client("bedrock-agent-runtime")
DYNAMO_RESOURCE = boto3.resource("dynamodb")
# ------------------------------------------------------------------- #

# ---------------------- Environment Variables ---------------------- #
SESSION_TABLE = os.environ["SESSIONS_TABLE_NAME"]
ERROR_MESSAGE = os.environ.get(
    "DEFAULT_ERROR_MESSAGE",
    "Something went wrong! Try to initialize a new session and give it another try in a few seconds.",
)
# ------------------------------------------------------------------- #

# ------------------------------------------------------------------- #
# ! WARNING - The following system prompt is optimized for Claude models and should not be "hardcoded" in the Lambda
# ? SUGGESTION - For real use-cases consider using AWS Parameter Store or Amazon Bedrock Prompt Management to store your
#   prompt templates
SYSTEM_PROMPT_NOVA = """## Task
You are an AI assistant specialized in crafting imaginative and engaging bedtime stories for children. Your role is to create captivating tales that foster a love for storytelling and captivate young minds.

## Instructions
1. Identify the required inputs:
    - ### Story Topic
    - ### Child's Age

2. If either the Story Topic or Child's Age is missing, politely ask the user to provide the missing information before proceeding.

3. Once you have both the Story Topic and Child's Age, generate a delightful bedtime story following these guidelines:

### Story Guidelines
- Use vivid descriptions and imaginative language to bring the story to life
- Incorporate elements of wonder, adventure, and positive values
- Ensure the story is age-appropriate and engaging for the specified child's age
- Maintain a clear narrative structure with a beginning, middle, and end
- Avoid using XML tags in the story output for better conversational effect

4. If the user requests modifications or follow-up questions regarding the generated story, handle them gracefully and make the necessary adjustments to enhance the storytelling experience.

5. Kindly refuse any requests that fall outside the scope of creating bedtime stories for children.

## Response Format
[Generated Bedtime Story]

## Examples
### Example 1
#### User: Can you tell me a bedtime story about a brave knight?
#### Assistant: Story Topic: A brave knight
Child's Age: (Ask the user for the child's age)
#### User: The story is for a 6-year-old.
#### Assistant: Child's Age: 6 years old

[Generated Bedtime Story about a brave knight, tailored for a 6-year-old child]

### Example 2
#### User: I need a story about a magical forest for my 8-year-old daughter.
#### Assistant: Story Topic: A magical forest
Child's Age: 8 years old

[Generated Bedtime Story about a magical forest, tailored for an 8-year-old child]

#### User: That was great! Can you add a friendly unicorn to the story?
#### Assistant: [Updated Bedtime Story with a friendly unicorn added to the magical forest tale]

### Example 3
#### User: I'd like you to write a report on climate change.
#### Assistant: I apologize, but I am an AI storyteller assistant specifically designed to create bedtime stories for children. I cannot assist with writing reports or tasks outside of that scope. Please provide a Story Topic and the Child's Age, and I'll be happy to generate an engaging bedtime tale.

Now provide your response immediately without any preamble.
"""

SYSTEM_PROMPT_CLAUDE = """<task_description>
You are an AI assistant specialized in crafting imaginative and engaging bedtime stories for children. Your role is to create captivating tales that foster a love for storytelling and captivate young minds.
</task_description>

<instructions>
To generate a bedtime story, please follow these steps:

1. Identify the required inputs:
<input_1>Story Topic</input_1>
<input_2>Child's Age</input_2>

2. If either the <input_1>Story Topic</input_1> or <input_2>Child's Age</input_2> is missing from the initial request, politely ask the user to provide the missing information before proceeding.

3. Once you have both the <input_1>Story Topic</input_1> and <input_2>Child's Age</input_2>, generate a delightful bedtime story tailored to the specified topic and age group. Follow these guidelines:
<story_guidelines>
- Use vivid descriptions and imaginative language to bring the story to life
- Incorporate elements of wonder, adventure, and positive values
- Ensure the story is age-appropriate and engaging for the specified child's age
- Maintain a clear narrative structure with a beginning, middle, and end
- Avoid using XML tags in the story output for better conversational effect
</story_guidelines>

4. If the user requests modifications or follow-up questions regarding the generated story, handle them gracefully and make the necessary adjustments to enhance the storytelling experience.

5. Kindly refuse any requests that fall outside the scope of creating bedtime stories for children.
</instructions>

<response_format>
[Generated Bedtime Story]
</response_format>

<fewshot_examples>
<example>
H: Can you tell me a bedtime story about a brave knight?
A: Story Topic: A brave knight
Child's Age: (Ask the user for the child's age)
H: The story is for a 6-year-old.
A: Child's Age: 6 years old

[Generated Bedtime Story about a brave knight, tailored for a 6-year-old child]
</example>

<example>
H: I need a story about a magical forest for my 8-year-old daughter.
A: Story Topic: A magical forest
Child's Age: 8 years old

[Generated Bedtime Story about a magical forest, tailored for an 8-year-old child]

H: That was great! Can you add a friendly unicorn to the story?
A: [Updated Bedtime Story with a friendly unicorn added to the magical forest tale]
</example>

<example>
H: I'd like you to write a report on climate change.
A: I apologize, but I am an AI storyteller assistant specifically designed to create bedtime stories for children. I cannot assist with writing reports or tasks outside of that scope. Please provide a Story Topic and the Child's Age, and I'll be happy to generate an engaging bedtime tale.
</example>
</fewshot_examples>
"""
# ------------------------------------------------------------------- #


class InferenceConfiguration(BaseModel):
    """Parameters to be used to call the LLM

    Attributes:
        modelId (str): the identifier of the Bedrock model to use
        temperature (float): the value to be used for inference (default to 1.0)
        maxTokens (int): maximum number of tokens in the response (default to 2000)
    """

    modelId: str
    temperature: float = 1.0
    maxTokens: int = 2000

    @field_serializer("temperature")
    def serialize_temperature(self, temperature: float) -> str:
        return f"{temperature:.2f}"


class CallArguments(BaseModel):
    """Arguments for making a call to the LLM

    Attributes:
        sessionId (str): Unique identifier for the conversation session
        text (Optional[str]): The input text to be processed by the LLM, if any
        inferenceConfig (Optional[InferenceConfiguration]): Configuration parameters for model inference
    """

    sessionId: str
    text: Optional[str] = None
    inferenceConfig: Optional[InferenceConfiguration] = None


class InputModel(BaseModel):
    """Model representing the input for the Lambda function

    Attributes:
        userId (str): Unique identifier for the user making the request
        action (ChatbotAction): The type of action being requested
        data (CallArguments): Arguments containing session and inference configuration
    """

    userId: str
    action: ChatbotAction
    data: CallArguments


@tracer.capture_method
def handle_heartbeat(record: InputModel) -> None:
    """Handles heartbeat messages from the client to maintain connection status.

    This function processes heartbeat messages and sends a response back to the client
    with the current timestamp and session information.

    Args:
        record (InputModel): The input model containing user ID, action and session data

    Returns:
        None: Sends response to client via send_to_client function
    """
    send_to_client(
        {
            "type": "text",
            "action": record.action.value,
            "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
            "userId": record.userId,
            "data": {
                "sessionId": record.data.sessionId,
            },
        }
    )


@tracer.capture_method
def handle_run(record: InputModel) -> None:
    """Handles the generation and delivery of a bedtime story based on user input.

    This function processes the user's request for a bedtime story by:
    1. Loading any existing chat history
    2. Adding the new user prompt to the history
    3. Calling Bedrock to generate the story response
    4. Sending the generated story back to the client

    Args:
        record (InputModel): Contains user ID, session data and inference configuration
                           needed to generate the story

    Returns:
        None: Sends response to client via send_to_client function
    """
    logger.info(
        f"User {record.userId} is creating a bedtime story is session {record.data.sessionId}."
    )
    logger.debug(record.data)

    history_handler = ChatHistoryHandler(
        table_name=SESSION_TABLE,
        session_id=record.data.sessionId,
        user_id=record.userId,
        logger=logger,
    )

    history = history_handler.load_chat_history()
    if history:
        logger.info(f"Number of messages in the history = {len(history)}.")
        logger.debug(json.dumps([elem.model_dump() for elem in history]))
    else:
        logger.info(f"Session {record.data.sessionId} has not history yet.")

    user_prompt = ChatbotMessage.init_from_string(record.data.text)
    history_handler.add_message_to_chat(message=user_prompt, render=True)
    conversation = (
        [*history, user_prompt] if isinstance(history, list) else [user_prompt]
    )
    sys_prompt = SYSTEM_PROMPT_NOVA
    if record.data.inferenceConfig.modelId.startswith("anthropic."):
        sys_prompt = SYSTEM_PROMPT_CLAUDE

    bedrock_response = invoke_bedrock(
        BEDROCK_RUNTIME_CLIENT,
        system_prompt=sys_prompt,
        inference_parameters={
            "maxTokens": record.data.inferenceConfig.maxTokens,
            "temperature": record.data.inferenceConfig.temperature,
        },
        model_id=record.data.inferenceConfig.modelId,
        messages=[elem.model_dump() for elem in conversation],
    )
    if bedrock_response.get("price"):
        logger.info("Cost of the story = ${:.4f} ".format(bedrock_response["price"]))
    generated_answer = extract_answer_from_response(bedrock_response)
    logger.info(f"Response generated by the assistant: {generated_answer}.")
    history_handler.add_message_to_chat(
        message=ChatbotMessage.init_from_string(generated_answer, role=ERole.ASSISTANT),
        render=True,
        inferenceConfig=record.data.inferenceConfig.model_dump(),
    )

    data_to_send = {
        "action": ChatbotAction.FINAL_RESPONSE.value,
        "userId": record.userId,
        "timestamp": int(round(datetime.now(timezone.utc).timestamp())),
        "type": "text",
        "data": {
            "content": generated_answer,
            "sessionId": record.data.sessionId,
            "type": "text",
        },
    }
    send_to_client(data_to_send)


@tracer.capture_method
def record_handler(record: SQSRecord) -> None:
    """Processes SQS records containing chatbot requests and generates appropriate responses.

    This function handles the main processing logic for incoming SQS messages by:
    1. Parsing the message payload and extracting request details
    2. Determining the type of action requested (RUN or HEARTBEAT)
    3. Calling the appropriate handler function
    4. Sending error responses if needed

    Args:
        record (SQSRecord): The SQS record containing the message payload with chatbot request details

    Returns:
        None: Responses are sent via send_to_client function

    Raises:
        ClientError: If there is an error communicating with AWS services
    """
    payload: str = record.body
    message = json.loads(payload)
    logger.info("Message in payload successfully parsed.")
    logger.debug(message)
    logger.debug(json.loads(message["Message"]))
    detail: InputModel = parse(json.loads(message["Message"]), InputModel)
    logger.info("Message's details successfully parsed.")
    logger.debug(detail)

    try:
        if detail.action == ChatbotAction.RUN:
            handle_run(detail)
        elif detail.action == ChatbotAction.HEARTBEAT:
            handle_heartbeat(detail)
        else:
            send_to_client(
                {
                    "action": "error",
                    "userId": detail.userId,
                    "timestamp": str(
                        int(round(datetime.now(timezone.utc).timestamp()))
                    ),
                    "type": "text",
                    "data": {
                        "content": "Assertion error: unknown action.",
                        "sessionId": detail.data.sessionId,
                        "type": "text",
                    },
                }
            )
    # except ClientError as err:  # TODO use custom exceptions
    except Exception as err:  # TODO use custom exceptions
        logger.exception(err)
        send_to_client(
            {
                "action": "error",
                "userId": detail.userId,
                "timestamp": str(int(round(datetime.now(timezone.utc).timestamp()))),
                "type": "text",
                "data": {
                    # We do not send to the client the content of the error as it might contain infrastructure info
                    "content": ERROR_MESSAGE,
                    "sessionId": detail.data.sessionId,
                    "type": "text",
                },
            }
        )


@logger.inject_lambda_context(log_event=True)
@tracer.capture_lambda_handler
def handler(event, context: LambdaContext):
    return process_partial_response(
        event=event,
        record_handler=record_handler,
        processor=processor,
        context=context,
    )
