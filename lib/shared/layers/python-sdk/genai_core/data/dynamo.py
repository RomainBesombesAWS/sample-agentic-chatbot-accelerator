# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------

from datetime import datetime, timezone
from typing import Dict, List, Optional

import boto3
from botocore.exceptions import ClientError
from genai_core.bedrock.types import ChatbotMessage, Role

DYNAMO_RESOURCE = boto3.resource("dynamodb")


class ChatHistoryHandler:
    """Handles chat history storage and retrieval in DynamoDB.

    This class provides functionality to store chat messages, load chat history,
    and manage references from chat history in a DynamoDB table.

    Attributes:
        _table: DynamoDB table resource for storing chat history
        _session_id: Unique identifier for the chat session
        _user_id: Identifier of the user for the chat session
        _logger: Logger instance for recording operations
    """

    def __init__(self, table_name: str, session_id: str, user_id: str, logger):
        self._table = DYNAMO_RESOURCE.Table(table_name)
        self._session_id = session_id
        self._user_id = user_id
        self._logger = logger

    def load_chat_history(self) -> Optional[List[ChatbotMessage]]:
        """Loads the complete chat history for the current session.

        Retrieves all chat messages for the current session from DynamoDB and converts
        them into ChatbotMessage objects. Messages are returned in chronological order
        based on when they were added to the history.

        Returns:
            Optional[List[ChatbotMessage]]: List of chat messages in chronological order,
                or None if no history exists for the session.
        """
        items = self._get_items()
        return self._items_to_messages(items) if items else None

    def load_references_from_history(self) -> Optional[Dict]:
        """Extracts and combines all references from AI messages in the chat history.

        Returns:
            Dict: Combined dictionary of all references from AI messages
        """
        items = self._get_items()
        if items is None:
            return None

        out = {}

        for item in items:
            refs = item.get("data", {}).get("references")
            if refs and item.get("type") == "assistant":
                out.update(refs)

        return out

    def add_message_to_chat(
        self,
        message: ChatbotMessage,
        render: bool,
        references: Optional[List[Dict]] = None,
        rationales: Optional[List[str]] = None,
        inferenceConfig: Optional[Dict] = None,
    ) -> None:
        """Adds a new message to the chat history.

        Args:
            message (ChatbotMessage): The message to add to history
            render (bool): Whether the message should be rendered in the UI
            references (Optional[List[Dict]], optional): List of reference metadata. Defaults to None.
            rationales (Optional[List[str]], optional): List of reasoning rationales. Defaults to None.
            inferenceConfig (Optional[Dict], optional): Configuration for inference. Defaults to None.

        Returns:
            None
        """
        message_data = {"content": message.get_message()}
        if references:
            message_data["references"] = references
        if rationales:
            message_data["rationales"] = rationales
        if inferenceConfig:
            message_data["inferenceConfig"] = inferenceConfig

        to_add = [
            {
                "data": message_data,
                "type": message.role.value,
                "render": render,
            }
        ]

        try:
            self._table.update_item(
                Key={"SessionId": self._session_id, "UserId": self._user_id},
                UpdateExpression="SET History = list_append(History, :new_message)",
                ExpressionAttributeValues={":new_message": to_add},
            )
            self._logger.info(
                f"Message added to history to session {self._session_id} - user {self._user_id}"
            )
        except ClientError:
            self._table.put_item(
                Item={
                    "SessionId": self._session_id,
                    "UserId": self._user_id,
                    "History": to_add,
                    "StartTime": datetime.now(timezone.utc).isoformat(),
                }
            )
            self._logger.info(
                f"New chat history created for session {self._session_id} - user {self._user_id}"
            )

    def _get_items(self) -> Optional[List]:
        response = None
        try:
            response = self._table.get_item(
                Key={"SessionId": self._session_id, "UserId": self._user_id}
            )
        except ClientError as error:
            if error.response["Error"]["Code"] == "ResourceNotFoundException":
                self._logger.warning(
                    "No record found with session id: %s", self.session_id
                )
            else:
                self._logger.exception(error)

        if response and "Item" in response:
            items = response["Item"]["History"]
        else:
            items = []

        return response["Item"]["History"] if response and "Item" in response else None

    @staticmethod
    def _items_to_messages(items: List) -> List[ChatbotMessage]:
        return [
            ChatbotMessage.init_from_string(
                message=item.get("data", {}).get("content", "???"),
                role=Role(item.get("type", "assistant")),
            )
            for item in items
        ]
