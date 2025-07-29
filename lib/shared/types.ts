/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/

/**
 * Enum representing the direction of message flow in relation to an SNS topic.
 * IN - Messages flowing into the SNS topic
 * OUT - Messages flowing out from the SNS topic
 */
export enum Direction {
    In = "IN",
    Out = "OUT",
}

/**
 * Enum representing different strategies for chunking text data.
 * FIXED_SIZE - Splits text into chunks of fixed token size with optional overlap
 * HIERARCHICAL - Creates a hierarchical structure of chunks with parent-child relationships
 * SEMANTIC - Chunks text based on semantic meaning and natural breakpoints
 * NONE - No chunking applied, processes text as-is
 */
export enum ChunkingStrategyType {
    FIXED_SIZE = "FIXED_SIZE",
    HIERARCHICAL = "HIERARCHICAL",
    SEMANTIC = "SEMANTIC",
    NONE = "NONE",
}

export enum SearchType {
    SEMANTIC = "SEMANTIC",
    HYBRID = "HYBRID",
}

export enum Framework {
    BEDROCK_MANAGED = "BEDROCK_MANAGED",
    STRANDS = "STRANDS",
}

/**
 * Interface defining properties for fixed-size text chunking strategy
 * @property maxTokens - Maximum number of tokens per chunk
 * @property overlapPercentage - Percentage of tokens to overlap between consecutive chunks
 *
 * @note Maximum numbed of tokens for Titan and Cohere models are 8192 and 512 respectively
 */
interface FixedChunkingProps {
    maxTokens: number;
    overlapPercentage: number;
}

/**
 * Interface defining properties for hierarchical text chunking strategy
 * @property overlapTokens - Number of tokens to overlap between parent and child chunks
 * @property maxParentTokenSize - Maximum number of tokens allowed in parent chunks
 * @property maxChildTokenSize - Maximum number of tokens allowed in child chunks
 *
 * @note Maximum numbed of tokens for Titan and Cohere models are 8192 and 512 respectively
 */
interface HierarchicalChunkingProps {
    overlapTokens: number;
    maxParentTokenSize: number;
    maxChildTokenSize: number;
}

/**
 * Interface defining properties for semantic text chunking strategy
 * @property bufferSize - Size of the buffer window used for analyzing semantic breakpoints
 * @property breakpointPercentileThreshold - Percentile threshold for determining semantic breakpoints
 * @property maxTokens - Maximum number of tokens allowed per semantic chunk
 *
 * @note Maximum numbed of tokens for Titan and Cohere models are 8192 and 512 respectively
 */
interface SemanticChunkingProps {
    bufferSize: number;
    breakpointPercentileThreshold: number;
    maxTokens: number;
}

/**
 * Interface defining the configuration properties for different text chunking strategies
 * @property type - The type of chunking strategy to use (Fixed, Hierarchical, Semantic, or None)
 * @property fixedChunkingProps - Optional configuration for fixed-size chunking strategy
 * @property hierarchicalChunkingProps - Optional configuration for hierarchical chunking strategy
 * @property semanticChunkingProps - Optional configuration for semantic chunking strategy
 */
interface ChunkingStrategyProps {
    type: ChunkingStrategyType;
    fixedChunkingProps?: FixedChunkingProps;
    hierarchicalChunkingProps?: HierarchicalChunkingProps;
    semanticChunkingProps?: SemanticChunkingProps;
}

/**
 * Interface defining configuration parameters for text inference
 * @property maxTokens - Maximum number of tokens to generate in the response
 * @property temperature - Controls randomness in the output (0.0-1.0, higher = more random)
 * @property topP - Controls diversity of output by limiting cumulative probability of tokens (0.0-1.0)
 */
interface TextInferenceConfiguration {
    maxTokens: number;
    temperature: number;
    topP: number;
}

/**
 * Interface defining configuration for Amazon Bedrock Guardrail that control model output
 * @property guardrailId - Unique identifier for the guardrail configuration
 * @property guardrailVersion - Version string for the guardrail configuration
 */
interface GuardrailConfiguration {
    guardrailId: string;
    guardrailVersion: string;
}
/**
 * Interface defining the configuration for text inference operations
 * @property textInferenceConfig - Configuration parameters for text inference including token limits and generation controls
 * @note This nested structure mirrors the boto3 API signature for consistency
 */
interface InferenceConfiguration {
    textInferenceConfig: TextInferenceConfiguration;
}
/**
 * Interface defining the configuration for text generation operations
 * @property inferenceConfig - Configuration for inference operations including text generation parameters
 * @property guardrailConfiguration - Optional configuration for Amazon Bedrock Guardrails to control model output
 * @note This nested structure mirrors the boto3 API signature for consistency
 */
interface GenerationConfiguration {
    inferenceConfig: InferenceConfiguration;
    guardrailConfiguration?: GuardrailConfiguration | null;
}

/**
 * Interface defining configuration for vector retrieval operations
 * @property numberOfResults - Number of results to return from the vector search
 * @property filter - Optional filter criteria for refining vector search results.
 * @property overrideSearchType -  Optional override for the search type (SEMANTIC or HYBRID). If not specified, uses the knowledge base default search type.
 * @note This nested structure mirrors the boto3 API signature for consistency
 */
interface VectorSearchConfiguration {
    numberOfResults: number;
    filter?: Record<string, any>;
    overrideSearchType?: SearchType;
}

/**
 * Interface defining configuration for retrieval operations
 * @property vectorSearchConfiguration - Configuration parameters for vector search operations
 * @note This nested structure mirrors the boto3 API signature for consistency
 */
interface RetrievalConfiguration {
    vectorSearchConfiguration: VectorSearchConfiguration;
}

/**
 * Interface defining parameters for Amazon Bedrock Guardrails configuration
 * @property version - Version string for the guardrail configuration
 * @property relevanceThreshold - Threshold value for determining content relevance (0.0-1.0)
 * @property groundingThreshold - Threshold value for grounding responses in source material (0.0-1.0)
 */
export interface GuardrailParameters {
    version: string;
    relevanceThreshold: number;
    groundingThreshold: number;
}

/**
 * Interface defining parameters for knowledge base configuration
 * @property chunkingStrategy - Configuration for text chunking strategy including type and specific properties
 * @property embeddingModel - Configuration for the embedding model
 *   - modelId: Identifier for the embedding model to use
 *   - vectorDimension: Dimension of the embedding vectors produced by the model
 * @property dataProcessings - Set of data processing steps to apply
 * @property description - Optional description of the knowledge base
 */
export interface KnowledgeBaseParameters {
    chunkingStrategy: ChunkingStrategyProps;

    embeddingModel: {
        modelId: string;
        vectorDimension: number;
    };

    dataProcessings: Set<string>;

    description?: string;
}

/**
 * Enum representing different action groups available for agents
 * @enum {string}
 * DATETIME - Action group for date and time related operations
 */
export enum ActionGroupName {
    DATETIME = "DATETIME",
}

/**
 * Interface defining parameters for agent configuration
 * @property actionGroups - Optional array of action groups that the agent can perform
 * @property knowledgeBases - Optional array of knowledge base IDs that the agent can access
 * @property orchestratingModelId - ID of the model used to orchestrate the agent's actions
 * @property instruction - Optional instruction string to guide the agent's behavior
 */
export interface AgentParameters {
    actionGroups?: ActionGroupName[];
    knowledgeBases?: string[];
    orchestratingModelId: string;
    crossRegion?: "us" | "eu" | "apac";
    instruction?: string;
}

/**
 * Interface defining parameters for data processing configuration
 * @property inputPrefix - Prefix for input data files/paths
 * @property dataSourcePrefix - Prefix for data source files/paths
 * @property processingPrefix - Prefix for processed data files/paths
 * @property stagingMidfix - Middle part of staging file/path names
 * @property transcribeMidfix - Middle part of transcribe file/path names
 * @property languageCode - Code representing the language for processing audio/video files with Amazon Transcribe
 */
export interface DataProcessingParameters {
    inputPrefix: string;
    dataSourcePrefix: string;
    processingPrefix: string;
    stagingMidfix: string;
    transcribeMidfix: string;
    languageCode: string;
}

/**
 * Configuration interface for the CDK deployment
 *
 * @property prefix - Prefix string used for naming resources
 * @property enableGeoRestrictions - Flag to enable geographic restrictions
 * @property allowedGeoRegions - List of allowed geographic regions
 * @property dataProcessingParameters - Configuration for data processing
 * @property guardrailParameters - Optional map of guardrail parameters by key
 * @property knowledgeBaseParameters - Map of knowledge base parameters by key
 * @property agentParameters - Map of agent parameters by key
 * @property inferenceConfig - Configuration for inference
 *   - knowledgeBaseId: ID of knowledge base
 *   - modelArn: ARN of model
 *   - generationConfiguration: Configuration for generation
 *   - retrievalConfiguration: Configuration for retrieval
 *   - name: Optional name
 * @property pollyDefaultParameters - Default parameters for Amazon Polly
 *   - voiceId: ID of voice to use
 *   - languageCode: Language code
 *   - engine: Engine type
 * @property transcribeDefaultParameters - Default parameters for Amazon Transcribe
 *   - languageCode: Language code
 * @property predefinedQuestions - List of predefined questions
 */

export interface SystemConfig {
    prefix: string;

    enableGeoRestrictions: boolean;

    allowedGeoRegions: string[];

    dataProcessingParameters: {
        [key: string]: DataProcessingParameters;
    };

    guardrailParameters?: {
        [key: string]: GuardrailParameters;
    };

    knowledgeBaseParameters: {
        [key: string]: KnowledgeBaseParameters;
    };

    agentParameters: {
        [key: string]: AgentParameters;
    };

    inferenceConfig: {
        knowledgeBaseId: string;
        modelArn: string;
        generationConfiguration: GenerationConfiguration;
        retrievalConfiguration: RetrievalConfiguration;
        name?: string | null;
    };

    pollyDefaultParameters: {
        voiceId: string;
        languageCode: string;
        engine: string;
    };

    transcribeDefaultParameters: {
        languageCode: string;
    };

    predefinedQuestions: string[];

    supportedModels: Record<string, string>;
}
