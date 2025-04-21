# -----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -----------------------------------------------------------------------
from __future__ import annotations

from abc import abstractmethod, ABC
from pathlib import Path
from typing import TYPE_CHECKING, Dict, Generator, Optional, Sequence, Union, List
import uuid
import datetime

if TYPE_CHECKING:
    from botocore.client import BaseClient
    from aws_lambda_powertools import Logger
    from logging import Logger as StdLogger
    from .types import RetrievedReference

from botocore.exceptions import ClientError
from genai_core.exceptions import (
    BadClient,
    BedrockRuntimeThrottlingException,
    BedrockRuntimeValidationException,
    KnowledgeBaseWithNoIndexedDocuments,
)

from .types import (
    Citation,
    EGuardrailAction,
    EStreamEvent,
    # KnowledgeBaseGenerateResponse,
    KnowledgeBaseInferenceConfiguration,
    AgentInferenceConfiguration,
    GenerateResponse,
    KnowledgeBaseGenerateResponse,
)


def generate_random_session_id():
    # Get current timestamp in ISO format
    timestamp = datetime.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    # Generate a random UUID
    random_uuid = str(uuid.uuid4())
    # Combine them to create a unique session ID
    session_id = f"{timestamp}-{random_uuid}"
    return session_id


class BaseCaller(ABC):
    """A class for making calls to Amazon Bedrock service (stream mode)."""

    __req_method__ = ("invoke_stream",)
    _session_id: str
    logger: Union[StdLogger, Logger]

    @property
    def session_id(self) -> Optional[str]:
        """Get the current session ID.

        Returns:
            str: The current session ID, or None if no session is active.
        """
        return self._session_id

    @session_id.setter
    def session_id(self, value: str) -> None:
        """Set the session ID.

        Args:
            value (str): The session ID to set.
        """
        self._session_id = value

    @abstractmethod
    def invoke(
        self,
        query: str,
    ) -> GenerateResponse:
        """See example of using the BaseCaller"""
        pass

    @abstractmethod
    def invoke_stream(
        self,
        query: str,
    ) -> Generator[Union[str, Citation, EGuardrailAction, EStreamEvent], None, None]:
        """See example of using the BaseCaller"""
        pass

    def start_new_session(self) -> None:
        """Resets the current session by clearing the session ID.

        This method clears the session ID to start a fresh conversation context.
        Any subsequent calls to retrieve_and_generate() will not include the previous
        session information.

        """
        self._session_id = None
        self._logger.info("Session reset")

    ######################################################## Private ########################################################
    def _check_client(self):
        """Validates that required methods exist on the client.

        Raises `BadClient` if any required methods are missing.
        """

        def is_valid_method(method_name: str) -> bool:
            return hasattr(self._client, method_name) and callable(
                getattr(self._client, method_name)
            )

        invalid_methods = [
            method for method in self.__req_method__ if not is_valid_method(method)
        ]

        if invalid_methods:
            raise BadClient(invalid_methods)


class AgentBaseCaller(BaseCaller):
    """A class for making calls to Amazon Bedrock Agent.

    This class handles interactions with the Bedrock Agent service, providing methods
    to retrieve (if a Knowledge Base is attached to the agent) and generate responses
    based on queries against the agent's knowledge bases and action groups.

    Attributes:
        __req_method__ (tuple): Required methods that must exist on the client.

    Args:
        client (BaseClient): Boto3 client for making API calls to Bedrock.
        config (AgentInferenceConfiguration): KBs configuration for agent inference.
        logger (Union[StdLogger, Logger]): Logger instance for tracking operations.
    """

    __req_method__ = ("invoke_agent",)

    def __init__(
        self,
        client: BaseClient,
        config: AgentInferenceConfiguration,
        logger: Union[StdLogger, Logger],
        userId: str,
    ):
        self._user_id = userId
        self._client = client
        self._check_client()

        self._config: AgentInferenceConfiguration = config
        self._logger = logger
        self._session_id = None

    def invoke(
        self,
        query: str,
    ):
        # TODO: implement non-streaming invoke for agent
        raise NotImplementedError("Not implemented")

    def invoke_stream(
        self,
        query: str,
    ) -> Generator[Union[str, Citation, EGuardrailAction, EStreamEvent], None, None]:
        """Retrieves information from the agent and generates a streaming response.

        Makes a streaming call to the Bedrock Agent service to retrieve relevant information
        based on the input query and generate responses as they become available.

        Args:
            query (str): The text query to send to the knowledge base.

        Yields:
            Union[str, Citation, EGuardrailAction, EStreamEvent]: A stream of:
                - Text responses as strings
                - Citations as Citation objects
                - Guardrail actions as EGuardrailAction enums
                - Stream completion event as EStreamEvent.STREAM_COMPLETE

        Raises:
            BedrockRuntimeValidationException: If the request parameters are invalid
            BedrockRuntimeThrottlingException: If request rate exceeds service limits
            ClientError: For other AWS service errors

        Note:
            If a session ID exists, it will be included in the request to maintain
            conversation context across multiple queries.
        """
        if not self._session_id:
            self._session_id = generate_random_session_id()

        input_args = {
            "sessionId": self._session_id,
            "agentId": self._config.agentId,
            "agentAliasId": self._config.agentAliasId,
            "enableTrace": True,
            "inputText": query,
            "sessionState": {
                "knowledgeBaseConfigurations": [
                    x.model_dump(mode="json", exclude_none=True)
                    for x in self._config.knowledgeBaseConfigurations
                ],
                "sessionAttributes": {"userId": self._user_id},
            },
        }

        # Add streamingConfigurations only if it exists
        if (
            hasattr(self._config, "streamingConfigurations")
            and self._config.streamingConfigurations is not None
        ):
            input_args["streamingConfigurations"] = (
                self._config.streamingConfigurations.model_dump(
                    mode="json",
                    exclude_none=True,
                )
            )

        try:
            response = self._client.invoke_agent(**input_args)

            event_stream = response["completion"]

            self._logger.info("Parsing streaming event")

            for event in event_stream:
                if "trace" in event:
                    trace_l1 = event["trace"]
                    # TODO: process trace
                    # - agentAliasId
                    # - agentId
                    # - callerChain
                    # - collaboratorName
                    # - sessionId
                    # - trace
                    if "trace" in trace_l1:
                        trace_l2 = trace_l1["trace"]
                        # TODO: process trace
                        # - customOrchestrationTrace
                        # - failureTrace
                        # - guardrailTrace
                        if "guardrailTrace" in trace_l2:
                            yield EGuardrailAction(trace_l2["guardrailTrace"]["action"])
                        # - orchestrationTrace
                        # - postProcessingTrace
                        # - routingClassifierTrace

                if "chunk" in event:
                    chunk = event["chunk"]
                    if "bytes" in chunk:
                        yield chunk["bytes"].decode()
                    if "attribution" in chunk and "citations" in chunk["attribution"]:
                        for citation in chunk["attribution"]["citations"]:
                            yield Citation(**citation)
        except ClientError as err:
            self._logger.exception(err)
            if err.response["Error"]["Code"].lower() == "ValidationException".lower():
                raise BedrockRuntimeValidationException(
                    err.response["Error"]["Message"]
                ) from err
            elif err.response["Error"]["Code"].lower() == "ThrottlingException".lower():
                raise BedrockRuntimeThrottlingException(
                    self._config.modelArn, err.response["Error"]["Message"]
                ) from err
            else:
                raise err

        yield EStreamEvent.STREAM_COMPLETE


class BedrockKnowledgeBaseCaller(BaseCaller):
    """A class for making calls to Amazon Bedrock Knowledge Base.

    This class handles interactions with the Bedrock Knowledge Base service, providing methods
    to retrieve and generate responses based on queries against a knowledge base.

    Attributes:
        __req_method__ (tuple): Required methods that must exist on the client.

    Args:
        client (BaseClient): Boto3 client for making API calls to Bedrock.
        config (KnowledgeBaseInferenceConfiguration): Configuration for knowledge base inference.
        logger (Union[StdLogger, Logger]): Logger instance for tracking operations.
    """

    __req_method__ = (
        "retrieve_and_generate",
        "retrieve_and_generate_stream",
    )

    def __init__(
        self,
        client: BaseClient,
        config: KnowledgeBaseInferenceConfiguration,
        logger: Union[StdLogger, Logger],
    ):
        self._client = client
        self._check_client()

        self._config: KnowledgeBaseInferenceConfiguration = config
        self._logger = logger
        self._session_id = None

    def invoke(self, query: str) -> KnowledgeBaseGenerateResponse:
        """Retrieves information from the knowledge base and generates a response.

        Makes a call to the Bedrock Knowledge Base service to retrieve relevant information
        based on the input query and generate a response.

        Args:
            query (str): The text query to send to the knowledge base.

        Returns:
            KnowledgeBaseGenerateResponse: Parsed response from the Bedrock Knowledge Base service
                containing the generated text, citations, and session information.

        Raises:
            BedrockRuntimeValidationException: If the request parameters are invalid
            BedrockRuntimeThrottlingException: If request rate exceeds service limits
            ClientError: For other AWS service errors

        Note:
            If a session ID exists, it will be included in the request to maintain
            conversation context across multiple queries.
        """
        input_args = {
            "input": {"text": query},
            "retrieveAndGenerateConfiguration": {
                "knowledgeBaseConfiguration": self._config.model_dump(
                    mode="json", exclude_none=True
                ),
                "type": "KNOWLEDGE_BASE",  # ! We ignore for the time being the "EXTERNAL_SOURCES" option
            },
        }
        try:
            response = self._client.retrieve_and_generate(**input_args)
            if not self._session_id and "sessionId" not in response:
                raise KnowledgeBaseWithNoIndexedDocuments(self._config.knowledgeBaseId)
            if not self._session_id:
                self._session_id = response["sessionId"]

            formatted_response = KnowledgeBaseGenerateResponse(**response)
        except ClientError as err:
            self._logger.exception(err)
            if err.response["Error"]["Code"] == "ValidationException":
                raise BedrockRuntimeValidationException(
                    err.response["Error"]["Message"]
                ) from err
            elif err.response["Error"]["Code"] == "ThrottlingException":
                raise BedrockRuntimeThrottlingException(
                    self._config.modelArn, err.response["Error"]["Message"]
                ) from err
            else:
                raise err

    def invoke_stream(
        self, query: str
    ) -> Generator[Union[str, Citation, EGuardrailAction, EStreamEvent], None, None]:
        """Retrieves information from the knowledge base and generates a streaming response.

        Makes a streaming call to the Bedrock Knowledge Base service to retrieve relevant information
        based on the input query and generate responses as they become available.

        Args:
            query (str): The text query to send to the knowledge base.

        Yields:
            Union[str, Citation, EGuardrailAction, EStreamEvent]: A stream of:
                - Text responses as strings
                - Citations as Citation objects
                - Guardrail actions as EGuardrailAction enums
                - Stream completion event as EStreamEvent.STREAM_COMPLETE

        Raises:
            BedrockRuntimeValidationException: If the request parameters are invalid
            BedrockRuntimeThrottlingException: If request rate exceeds service limits
            ClientError: For other AWS service errors

        Note:
            If a session ID exists, it will be included in the request to maintain
            conversation context across multiple queries.
        """
        input_args = {
            "input": {"text": query},
            "retrieveAndGenerateConfiguration": {
                "knowledgeBaseConfiguration": self._config.model_dump(
                    mode="json", exclude_none=True
                ),
                "type": "KNOWLEDGE_BASE",
            },
        }
        if self._session_id:
            input_args["sessionId"] = self._session_id

        try:
            response = self._client.retrieve_and_generate_stream(**input_args)

            if not self._session_id and "sessionId" not in response:
                raise KnowledgeBaseWithNoIndexedDocuments(self._config.knowledgeBaseId)
            if not self._session_id:
                self._session_id = response["sessionId"]
            event_stream = response["stream"]

            self._logger.info("Parsing streaming event")

            for event in event_stream:
                if "output" in event:
                    yield event["output"]["text"]
                if "citation" in event:
                    yield Citation(**event["citation"]["citation"])
                if "guardrail" in event:
                    yield EGuardrailAction(event["guardrail"]["action"])
        except ClientError as err:
            self._logger.exception(err)
            if err.response["Error"]["Code"].lower() == "ValidationException".lower():
                raise BedrockRuntimeValidationException(
                    err.response["Error"]["Message"]
                ) from err
            elif err.response["Error"]["Code"].lower() == "ThrottlingException".lower():
                raise BedrockRuntimeThrottlingException(
                    self._config.modelArn, err.response["Error"]["Message"]
                ) from err
            else:
                raise err

        yield EStreamEvent.STREAM_COMPLETE


class FormatCitations:
    """A class for formatting citations and references from knowledge base responses.

    This class processes citation information from knowledge base responses and formats them
    into standardized reference and citation objects for display or further processing.

    Attributes:
        _citations (Sequence[Citation]): The sequence of Citation objects to process
        _unique_references (Sequence[RetrievedReference]): Deduplicated list of references

    Args:
        citations (Sequence[Citation]): The sequence of Citation objects to format
    """

    def __init__(self, citations: Sequence[Citation]):
        self._citations = citations
        self._unique_references: Sequence[RetrievedReference] = (
            self._get_unique_references()
        )

    def _get_unique_references(self):
        unique_references = set()
        for cit in self._citations:
            retrieved_reference = cit.retrievedReferences
            for ref in retrieved_reference:
                unique_references.add(ref)
        return list(unique_references)

    def get_references(self) -> Sequence[Dict]:
        """Get formatted references from the unique references.

        Returns:
            Sequence[Dict]: A list of dictionaries containing formatted reference information.
            Each dictionary has the following keys:
                - referenceId (str): Unique identifier for the reference
                - uri (str): URI location of the referenced document
                - pageNumber (str): Page number where the reference appears
                - content (str): The referenced content
                - documentTitle (str): Title of the source document
        """
        references = []
        for ref_id, ref in enumerate(self._unique_references):
            references.append(
                {
                    "referenceId": str(ref_id + 1),
                    "uri": ref.location.get_id(),
                    "pageNumber": str(ref.get_page_number()),
                    "content": ref.content.get_content(),
                    "documentTitle": (
                        Path(ref.metadata["fileName"]).stem
                        if "fileName" in ref.metadata
                        else ref.location.get_id()
                    ),
                }
            )
        return references

    def get_formatted_citations(self) -> Sequence[Dict]:
        """Get formatted citations with reference IDs and locations.

        Returns:
            Sequence[Dict]: A list of dictionaries containing formatted citation information.
            Each dictionary has the following keys:
                - referenceId (int): ID of the reference (1-based index)
                - location (int): End position of the citation in the response text

        Note:
            Citations are sorted by referenceId before being returned.
        """
        formatted_citations = []
        for cit in self._citations:
            response_part = cit.generatedResponsePart.textResponsePart
            for ref in cit.retrievedReferences:
                formatted_citations.append(
                    {
                        "referenceId": self._unique_references.index(ref) + 1,
                        "location": response_part.span.end,
                    }
                )
        return sorted(
            formatted_citations, key=lambda x: (x["location"], x["referenceId"])
        )


def include_refs_into_answer(citations: Sequence[Dict], answer: str) -> str:
    """Insert citation references into an answer text at specified locations.

    Takes a list of citations with reference IDs and locations, and inserts them into
    the answer text as superscript numbers. Multiple citations at the same location
    are grouped together.

    Args:
        citations (Sequence[Dict]): List of citation dictionaries, each containing:
            - referenceId (int): ID of the reference to cite
            - location (int): Position in the text to insert the citation
        answer (str): The original answer text to add citations to

    Returns:
        str: The answer text with citation references inserted as superscript numbers

    Example:
        >>> citations = [
        ...     {"referenceId": 1, "location": 10},
        ...     {"referenceId": 2, "location": 10},
        ...     {"referenceId": 3, "location": 20}
        ... ]
        >>> answer = "This is a test answer with multiple citations."
        >>> include_refs_into_answer(citations, answer)
        'This is a <sup>[1,2]</sup>test answer<sup>[3]</sup> with multiple citations.'
    """
    location_groups = {}
    for citation in citations:
        location = citation["location"]
        ref_id = citation["referenceId"]
        if location not in location_groups:
            location_groups[location] = []
        location_groups[location].append(ref_id)

    # Insert grouped citations into the answer
    result = answer
    for location, ref_ids in sorted(location_groups.items(), reverse=True):
        # Create combined citation string [1][2] for citations at the same location
        citation_str = "".join(f"<sup>[{ref_id}]</sup>" for ref_id in sorted(ref_ids))
        result = result[:location] + citation_str + result[location:]

    return result
