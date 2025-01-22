# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------

from __future__ import annotations

import json
from enum import Enum
from typing import Dict, List, Optional, Union

from pydantic import BaseModel, field_serializer

DEFAULT_ANSWER = "Sorry, something went wrong. Can you please reformulate your query?"


class Role(Enum):
    """Defines the possible roles in a chatbot conversation.

    Attributes:
        ASSISTANT: Role representing the AI assistant/chatbot
        USER: Role representing the human user interacting with the chatbot
    """

    ASSISTANT = "assistant"
    USER = "user"


class SearchTypes(Enum):
    """Defines the possible search types for knowledge base queries.

    Attributes:
        SEMANTIC: Pure semantic search using embeddings and vector similarity
        HYBRID: Combined semantic and keyword-based search approach
    """

    SEMANTIC = "SEMANTIC"
    HYBRID = "HYBRID"


class ChatbotMessage(BaseModel):
    """Represents a message in a chatbot conversation.

    Attributes:
        role (Role): The role of the entity sending the message.
            See `Role` for valid options.
        content (List[Dict[str, str]]): A list of dictionaries representing the content of the message.
            This format follows specifications of Bedrock Converse API.

    Examples:
        >>> message = ChatbotMessage(role=Role.USER, content=[{"text": "Hello, how are you?"}])
    """

    role: Role
    content: List[Dict[str, Union[str, Dict]]]

    @staticmethod
    def init_from_string(message: str, role: Role = Role.USER) -> ChatbotMessage:
        return ChatbotMessage(role=role, content=[{"text": message}])

    @field_serializer("role")
    def serialize_role(self, role: Role):
        return role.value

    def get_message(self, default_answer: Optional[str] = None) -> str:
        if not self.content:
            return default_answer if default_answer else DEFAULT_ANSWER

        if "text" in self.content[0]:
            return self.content[0]["text"]

        return json.dumps(self.content[0])
