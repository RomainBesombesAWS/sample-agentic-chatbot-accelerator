# ---------------------------------------------------------------------------- #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ---------------------------------------------------------------------------- #
import json
import os
from typing import Mapping

import boto3
import pydantic
from aws_lambda_powertools import Logger, Tracer
from aws_lambda_powertools.event_handler.graphql_appsync.router import Router
from botocore.exceptions import ClientError
from genai_core.api_helper.auth import fetch_user_id
from genai_core.api_helper.types import StatusResponse
from genai_core.bedrock.types import (
    AgentInferenceConfiguration,
    KnowledgeBaseInferenceConfiguration,
)
