# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------

import functools
import re
from typing import Callable, List, Mapping, Optional, Sequence

PRICE_PER_1000_TOKEN = {
    "anthropic.claude-3-sonnet-20240229-v1:0": {
        "input": 0.003,
        "output": 0.015,
    },
    "anthropic.claude-3-5-sonnet-20240620-v1:0": {
        "input": 0.003,
        "output": 0.015,
    },
    "anthropic.claude-3-haiku-20240307-v1:0": {
        "input": 0.00025,
        "output": 0.00125,
    },
    "amazon.nova-micro-v1:0": {
        "input": 0.000035,
        "output": 0.00014,
    },
    "amazon.nova-lite-v1:0": {
        "input": 0.00006,
        "output": 0.00024,
    },
    "amazon.nova-pro-v1:0": {
        "input": 0.0008,
        "output": 0.0032,
    },
}


def compute_price_decorator(func: Callable) -> Callable:
    """Decorator function to compute the price based on the number of input/output tokens used by the decorated function.

    Args:
        func (callable): The function to be decorated.

    Returns:
        callable: A new function that wraps the original function and computes the price based on token usage.

    The decorated function should have the following signature:
        func(bedrock_client, system_prompt, inference_parameters, model_id, messages, *args, **kwargs)

    The decorated function will execute the original function and then compute the price based on the token usage.
    The price is calculated using the `PRICE_PER_1000_TOKEN` dictionary, which maps model IDs to the prices for input and output tokens.
    If the model ID is not found in the `PRICE_PER_1000_TOKEN` dictionary, the price is set to `None`.

    The computed price is added to the response dictionary under the 'price' key.
    """

    @functools.wraps(func)
    def wrapper(
        bedrock_client,
        system_prompt: str,
        inference_parameters: Mapping,
        model_id: str,
        messages: Sequence[Mapping],
        *args,
        **kwargs,
    ):
        response = func(
            bedrock_client,
            system_prompt,
            inference_parameters,
            model_id,
            messages,
            *args,
            **kwargs,
        )

        nb_input_tokens = response["usage"]["inputTokens"]
        nb_output_tokens = response["usage"]["outputTokens"]
        if model_id in PRICE_PER_1000_TOKEN:
            price = (
                nb_input_tokens * PRICE_PER_1000_TOKEN[model_id]["input"]
            ) / 1000 + (
                PRICE_PER_1000_TOKEN[model_id]["output"] * nb_output_tokens
            ) / 1000
        else:
            price = None

        response["price"] = price
        return response

    return wrapper


@compute_price_decorator
def invoke_bedrock(
    bedrock_client,
    system_prompt: str,
    inference_parameters: Mapping,
    model_id: str,
    messages: Sequence[Mapping],
) -> Mapping:
    """
    Invokes the Amazon Bedrock service to generate a response based on the provided messages and system prompt.

    Args:
        bedrock_client (BedRockClient): The Amazon Bedrock client instance.
        system_prompt (str): The system prompt to provide context for the conversation.
        inference_parameters (Mapping): A dictionary containing the inference parameters for the Bedrock model.
        model_id (str): The ID of the Bedrock model to use.
        messages (Sequence[Mapping]): A sequence of dictionaries representing the conversation messages.

    Returns:
        Mapping: A dictionary containing the response from the Bedrock service and the computed price.
    """
    response = bedrock_client.converse(
        modelId=model_id,
        messages=messages,
        system=[{"text": system_prompt}],
        inferenceConfig=inference_parameters,
    )
    return response


def extract_answer_from_response(response: Mapping) -> str:
    """
    Extracts the answer text from the given Bedrock's response.

    Args:
        response (Mapping): A dictionary containing the response from the Bedrock service.

    Returns:
        str: The extracted answer text from the response.
    """
    message = response["output"]["message"]
    return message["content"][0]["text"]


def append_message_to_chat_history(messages: List[Mapping], response) -> None:
    """Appends the message from the given response to the list of chat messages.

    Args:
        messages (List[Mapping]): A list of dictionaries representing the conversation messages.
        response (Mapping): A dictionary containing the response from the Bedrock service.
    """
    message = response["output"]["message"]
    messages.append(message)


def extract_tag_content(llm_response: str, tag: str) -> Optional[str]:
    """Extracts content between XML-style tags from a string.

    Args:
        llm_response (str): The string containing the tagged content
        tag (str): The name of the tag to extract content from

    Returns:
        Optional[str]: The content between the tags if found, None otherwise.
            If opening/closing tags are missing, they will be added automatically.

    Examples:
        >>> extract_tag_content("<foo>bar</foo>", "foo")
        'bar'
    """
    if f"<{tag}>" not in llm_response:
        llm_response = f"<{tag}>" + llm_response
    if f"</{tag}>" not in llm_response:
        llm_response = llm_response + f"</{tag}>"
    pattern = f"<{tag}>(.*?)</{tag}>"
    matches = re.findall(pattern, llm_response, re.DOTALL)

    # filter out empty matches
    matches = [elem for elem in matches if elem]

    return matches[-1] if matches else None
