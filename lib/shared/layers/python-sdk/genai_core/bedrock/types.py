# ----------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ----------------------------------------------------------------------

from __future__ import annotations

import json
from enum import Enum
from typing import Dict, List, Optional, TypedDict, Union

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


# ----------------------------------------------------------------------------------- #
#  Definition of Types for Bedrock Knowledge Bases retrieve and generate configuration
# ----------------------------------------------------------------------------------- #


class GuardrailConfiguration(BaseModel):
    """Configuration for Amazon Bedrock Guardrails that control model behavior.

    Attributes:
        guardrailId (str): The unique identifier for the guardrail configuration
        guardrailVersion (str): The version of the guardrail configuration being used
    """

    guardrailId: str
    guardrailVersion: str


class InferenceConfig(BaseModel):
    """Configuration for model inference parameters.

    Attributes:
        maxTokens (int): Maximum number of tokens to generate in the response
        temperature (float): Controls randomness in response generation. Higher values (e.g. 1.0) make output more random,
            lower values (e.g. 0.1) make it more focused and deterministic
        topP (float): Nucleus sampling parameter that controls diversity of generated tokens. Default 0.999
        stopSequences (Optional[List[str]]): List of sequences that will stop text generation when encountered. Default None
    """

    maxTokens: int
    temperature: float
    topP: float = 0.999
    stopSequences: Optional[List[str]] = None


class KBInferenceConfig(TypedDict):
    """Configuration for knowledge base inference parameters.

    Attributes:
        textInferenceConfig (InferenceConfig): Configuration object containing text generation parameters
            like max tokens, temperature, etc. See InferenceConfig for details.
    """

    textInferenceConfig: InferenceConfig


class PerformanceConfig(Enum):
    """Defines performance configuration options for knowledge base operations.

    Attributes:
        STANDARD: Standard performance configuration with default settings
        OPTIMIZED: Optimized performance configuration for improved latency
    """

    STANDARD = "standard"
    OPTIMIZED = "optimized"


class KBPerformanceConfig(TypedDict):
    """Configuration for knowledge base performance settings.

    This class defines performance-related settings for knowledge base operations,
    allowing control over latency optimization and other performance parameters.

    Attributes:
        latency (PerformanceConfig): Performance configuration for latency optimization.
            Controls whether standard or optimized latency settings are used.
            Defaults to PerformanceConfig.STANDARD.
            See PerformanceConfig enum for valid options.

    Examples:
        >>> config = KBPerformanceConfig(latency=PerformanceConfig.OPTIMIZED)
    """

    latency: PerformanceConfig = PerformanceConfig.STANDARD


class KBPromptTemplate(TypedDict):
    """Configuration for knowledge base prompt template for generating answers.

    This class defines the template used for generating answers based on content retrieved from the knowledge base.
    The template can contain placeholders that will be filled with actual values during query time.

    Attributes:
        textPromptTemplate (str): The prompt template string containing the text pattern to be used
            for generating prompts. May include placeholders in a format specified by the
            knowledge base implementation.

    Examples:
        >>> template = KBPromptTemplate(textPromptTemplate="Answer the question: {question}")
    """

    textPromptTemplate: str


class KnowledgeBaseGenerationConfiguration(BaseModel):
    """
    This class defines the configuration parameters used to control how responses are generated
    from knowledge base content, including inference settings, performance optimization,
    prompt templates and guardrails.

    Attributes:
        inferenceConfig (KBInferenceConfig): Configuration for inference parameters like
            max tokens, temperature etc. See KBInferenceConfig for details.
        performanceConfig (KBPerformanceConfig): Configuration for performance optimization
            settings like latency. See KBPerformanceConfig for details.
        promptTemplate (Optional[KBPromptTemplate]): Template used for generating prompts.
            If not provided, the default Bedrock prompt template will be used.
        guardrailConfiguration (Optional[GuardrailConfiguration]): Configuration for
            Bedrock Guardrails to control model behavior.

    Notes:
        - Ignoring `additionalModelRequestFields` because we don't plan, unless proven useful, to use custom model parameters specific to the language model being used.
        - If promptTemplate is empty, the default one will be used. Check out in the Bedrock Console for the latest version of the default Bedrock prompt template.
    """

    inferenceConfig: KBInferenceConfig
    performanceConfig: KBPerformanceConfig
    promptTemplate: Optional[KBPromptTemplate] = None
    guardrailConfiguration: Optional[GuardrailConfiguration] = None


class KnowledgeBaseOrchestrationConfiguration(BaseModel):
    """Controls query preprocessing and retrieval optimization before response generation.

    This class defines configuration parameters for orchestrating knowledge base queries,
    including how queries are preprocessed and optimized before retrieving responses.

    Attributes:
        inferenceConfig (KBInferenceConfig): Configuration for inference parameters like
            max tokens, temperature etc. See KBInferenceConfig for details.
        performanceConfig (KBPerformanceConfig): Configuration for performance optimization
            settings like latency. See KBPerformanceConfig for details.
        promptTemplate (Optional[KBPromptTemplate]): Template used for generating prompts.
            If not provided, the default template will be used.
        queryTransformationConfiguration (Dict): Configuration for query transformation.
            Defaults to {"type": "QUERY_DECOMPOSITION"} which enables breaking down
            complex queries into simpler sub-queries.

    Examples:
        >>> config = KnowledgeBaseOrchestrationConfiguration(
        ...     inferenceConfig=kb_inference_config,
        ...     performanceConfig=kb_performance_config
        ... )
    """

    inferenceConfig: KBInferenceConfig
    performanceConfig: KBPerformanceConfig
    promptTemplate: Optional[KBPromptTemplate] = None
    queryTransformationConfiguration: Dict = {"type": "QUERY_DECOMPOSITION"}


class SearchType(Enum):
    """Defines the search types available for knowledge base retrieval.

    Attributes:
        HYBRID: Combined semantic and keyword-based search approach
        SEMANTIC: Pure semantic search using embeddings and vector similarity
    """

    HYBRID = "HYBRID"
    SEMANTIC = "SEMANTIC"


class MetadataAttributeTypes(Enum):
    """Defines the supported data types for metadata attributes in knowledge base entries.

    Attributes:
        STRING: String data type for text values
        NUMBER: Numeric data type for integer or float values
        BOOLEAN: Boolean data type for true/false values
        STRING_LIST: List of strings data type for multiple text values
    """

    STRING = "STRING"
    NUMBER = "NUMBER"
    BOOLEAN = "BOOLEAN"
    STRING_LIST = "STRING_LIST"


class MetadataAttribute(BaseModel):
    """Defines metadata attributes for knowledge base entries.

    This class represents the structure of metadata attributes that can be associated with
    knowledge base entries, specifying their description, key name, and data type.

    Attributes:
        description (str): A description of what this metadata attribute represents
        key (str): The key name used to identify this metadata attribute
        type (str): The data type of this metadata attribute. Should be one of the types
            defined in MetadataAttributeTypes enum.

    Examples:
        >>> attr = MetadataAttribute(
        ...     description="Document author name",
        ...     key="author",
        ...     type="STRING"
        ... )
    """

    description: str
    key: str
    type: str


class ImplicitFilterConfiguration(BaseModel):
    """Configuration for implicit filtering of knowledge base results.

    This class defines the configuration for implicit filtering of knowledge base query results
    based on metadata attributes and a model used for filtering.

    Attributes:
        metadataAttributes (List[MetadataAttribute]): List of metadata attributes to use for filtering.
            See MetadataAttribute class for details on attribute structure.
        modelArn (str): The Amazon Resource Name (ARN) of the model to use for implicit filtering.

    Examples:
        >>> config = ImplicitFilterConfiguration(
        ...     metadataAttributes=[MetadataAttribute(description="doc type", key="type", type="STRING")],
        ...     modelArn="arn:aws:bedrock:us-west-2:123456789012:model/my-filter-model"
        ... )
    """

    metadataAttributes: List[MetadataAttribute]
    modelArn: str


# ############### #
# /* Reranking */ #
# ############### #
class RerankingMetadataSelectionMode(Enum):
    """Defines the selection modes for reranking metadata fields.

    This enum specifies which metadata fields should be taken into account during the reranking process.

    Attributes:
        SELECTIVE: Only include/exclude specific metadata fields defined in the configuration
        ALL: Include all available metadata fields in reranking
    """

    SELECTIVE = "SELECTIVE"
    ALL = "ALL"


class RerankingFieldName(TypedDict):
    """Represents a field name used in reranking configuration.

    Attributes:
        fieldName (str): The name of the field to be included/excluded in reranking
    """

    fieldName: str


class RerankingSelectiveModeConfiguration(BaseModel):
    """Configuration for selective mode reranking field inclusion/exclusion.

    This class defines which specific fields should be included or excluded when
    reranking is performed in selective mode.

    Attributes:
        fieldsToExclude (List[RerankingFieldName]): List of field names to exclude from reranking
        fieldsToInclude (List[RerankingFieldName]): List of field names to include in reranking

    Examples:
        >>> config = RerankingSelectiveModeConfiguration(
        ...     fieldsToExclude=[{"fieldName": "timestamp"}],
        ...     fieldsToInclude=[{"fieldName": "title"}, {"fieldName": "content"}]
        ... )
    """

    fieldsToExclude: List[RerankingFieldName]
    fieldsToInclude: List[RerankingFieldName]


class RerankingMetadataConfiguration(BaseModel):
    """Configuration for metadata handling during reranking.

    This class defines how metadata fields should be handled during the reranking process,
    including which selection mode to use and specific field configurations.

    Attributes:
        selectionMode (RerankingMetadataSelectionMode): The mode for selecting which metadata
            fields to include in reranking. See RerankingMetadataSelectionMode enum for options.
        selectiveModeConfiguration (RerankingSelectiveModeConfiguration): Configuration for
            selective mode, specifying which fields to include/exclude. Only used when
            selectionMode is SELECTIVE.

    Examples:
        >>> config = RerankingMetadataConfiguration(
        ...     selectionMode=RerankingMetadataSelectionMode.SELECTIVE,
        ...     selectiveModeConfiguration=RerankingSelectiveModeConfiguration(
        ...         fieldsToInclude=[{"fieldName": "title"}],
        ...         fieldsToExclude=[{"fieldName": "timestamp"}]
        ...     )
        ... )
    """

    selectionMode: RerankingMetadataSelectionMode
    selectiveModeConfiguration: RerankingSelectiveModeConfiguration


class RerankingModelConfiguration(TypedDict):
    """Configuration for reranking model used to reorder knowledge base results.

    This class defines the configuration for a reranking model that can be used to
    reorder and optimize the relevance of knowledge base query results.

    Attributes:
        modelArn (str): The Amazon Resource Name (ARN) of the reranking model to use.
            This should be a valid ARN pointing to a model that supports reranking.

    Examples:
        >>> config = RerankingModelConfiguration(
        ...     modelArn="arn:aws:bedrock:us-west-2:123456789012:model/my-reranking-model"
        ... )

    Notes:
        - Ignoring `additionalModelRequestFields` because we don't plan, unless proven useful, to use custom model parameters specific to the language model being used.
    """

    modelArn: str


class BedrockRerankingConfiguration(BaseModel):
    """Configuration for Bedrock reranking functionality.

    This class defines the configuration parameters for reranking results using Bedrock,
    including metadata handling, model configuration, and number of results to rerank.

    Attributes:
        metadataConfiguration (RerankingMetadataConfiguration): Configuration for how metadata
            should be handled during reranking. See RerankingMetadataConfiguration for details.
        modelConfiguration (RerankingModelConfiguration): Configuration for the reranking model to be used. See RerankingModelConfiguration for details.
        numberOfRerankedResults (Optional[int]): Number of results to rerank. If not specified, all retrieved results will be reranked.

    Examples:
        >>> config = BedrockRerankingConfiguration(
        ...     metadataConfiguration=metadata_config,
        ...     modelConfiguration=model_config,
        ...     numberOfRerankedResults=10
        ... )
    """

    metadataConfiguration: RerankingMetadataConfiguration
    modelConfiguration: RerankingModelConfiguration
    numberOfRerankedResults: Optional[int] = None


class RerankingConfiguration(BaseModel):
    """Configuration for reranking functionality in knowledge base queries.

    This class defines the configuration for reranking search results, including the
    Bedrock reranking configuration and reranking type.

    Attributes:
        bedrockRerankingConfiguration (BedrockRerankingConfiguration): Configuration for
            Bedrock reranking functionality. See BedrockRerankingConfiguration for details.
        type (str): The type of reranking to use. Defaults to "BEDROCK_RERANKING_MODEL".

    Examples:
        >>> config = RerankingConfiguration(
        ...     bedrockRerankingConfiguration=bedrock_config,
        ...     type="BEDROCK_RERANKING_MODEL"
        ... )
    """

    bedrockRerankingConfiguration: BedrockRerankingConfiguration
    type: str = "BEDROCK_RERANKING_MODEL"


class KnowledgeBaseRetrievalConfiguration(BaseModel):
    """Configuration for retrieving results from a knowledge base.

    This class defines parameters for controlling how results are retrieved from the knowledge base,
    including number of results, filtering, search type and reranking options.

    Attributes:
        numberOfResults (int): The number of results to retrieve from the knowledge base
        filter (Optional[Dict]): Optional dictionary specifying filter criteria on the metadata for the search.
            See https://docs.aws.amazon.com/bedrock/latest/userguide/kb-test-config.html
            and boto3 documentation https://boto3.amazonaws.com/v1/documentation/api/latest/reference/services/bedrock-agent-runtime/client/retrieve_and_generate.html
        overrideSearchType (Optional[SearchType]): Optional override for the search type (SEMANTIC or HYBRID).
            If not specified, uses the knowledge base default search type.
        implicitFilterConfiguration (Optional[ImplicitFilterConfiguration]): Optional configuration for
            implicit filtering of results based on metadata. See ImplicitFilterConfiguration for details.
        rerankingConfiguration (Optional[RerankingConfiguration]): Optional configuration for reranking
            the retrieved results. See RerankingConfiguration for details.

    Examples:
        >>> config = KnowledgeBaseRetrievalConfiguration(
        ...     numberOfResults=10,
        ...     overrideSearchType=SearchType.SEMANTIC,
        ...     filter={
        ...         "andAll": [
        ...             { "equals": { "key": "genre", "value": "strategy" } },
        ...             { "greaterThanOrEquals": { "key": "year", "value": 2023 } }
        ...         ]
        ...     }
        ... )
    """

    numberOfResults: int
    filter: Optional[Dict] = None
    overrideSearchType: Optional[SearchType] = None
    implicitFilterConfiguration: Optional[ImplicitFilterConfiguration] = None
    rerankingConfiguration: Optional[RerankingConfiguration] = None


class KnowledgeBaseInferenceConfiguration(BaseModel):
    # TODO specify that this corresponds to `knowledgeBaseConfiguration`
    knowledgeBaseId: str
    modelArn: str
    generationConfiguration: KnowledgeBaseGenerationConfiguration
    retrievalConfiguration: KnowledgeBaseRetrievalConfiguration
    orchestrationConfiguration: Optional[KnowledgeBaseOrchestrationConfiguration] = None
