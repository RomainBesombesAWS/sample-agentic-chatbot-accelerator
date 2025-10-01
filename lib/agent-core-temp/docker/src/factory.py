# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
from strands.models import BedrockModel

from .types import ModelConfiguration

MODELS_THAT_SUPPORT_CACHING = (
    "us.amazon.nova-micro-v1:0",
    "us.amazon.nova-lite-v1:0",
    "us.amazon.nova-pro-v1:0",
    "us.anthropic.claude-sonnet-4-20250514-v1:0",
    "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
    "us.anthropic.claude-3-5-haiku-20241022-v1:0",
)


def create_model(configuration: ModelConfiguration) -> BedrockModel:
    model_args = {
        "model_id": configuration.modelId,
        # "cache_prompt": (
        #     "default" if configuration.modelId in MODELS_THAT_SUPPORT_CACHING else None
        # ),
        "max_tokens": configuration.parameters.maxTokens,
        "temperature": configuration.parameters.temperature,
        "top_p": configuration.parameters.topP,
        "stop_sequences": configuration.parameters.stopSequences,
    }
    return BedrockModel(**model_args)
