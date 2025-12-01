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
    AGENT_CORE = "AGENT_CORE",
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
        modelId:
            | "amazon.titan-embed-text-v2:0"
            | "cohere.embed-english-v3"
            | "cohere.embed-multilingual-v3";
        vectorDimension: 256 | 512 | 1024;
    };

    dataProcessings: Set<string>;

    description?: string;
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

interface Tool {
    name: string;
    description: string;
    invokesSubAgent: boolean;
}

interface McpServer {
    name: string;
    mcpUrl: string;
    identityName?: string;
    description: string;
    runtimeID?: string;
}

interface IngestionLambdaProps {
    timeoutInMinutes: number;
    reservedConcurrency?: number;
}

interface ObservabilityProps {
    enableTransactionSearch: boolean;
    indexingPercentage: number;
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
 * @property pollyDefaultParameters - Default parameters for Amazon Polly
 *   - voiceId: ID of voice to use
 *   - languageCode: Language code
 *   - engine: Engine type
 * @property transcribeDefaultParameters - Default parameters for Amazon Transcribe
 *   - languageCode: Language code
 * @property supportedModels - Record mapping model names to their identifiers
 * @property toolRegistry - Array of Tool objects defining available tools
 * @property ingestionLambdaProps - Configuration properties for ingestion Lambda function
 * @property agentCoreObservability - If defined, enables AgentCore Observability
 */

export interface SystemConfig {
    prefix: string;

    enableGeoRestrictions: boolean;

    allowedGeoRegions: string[];

    dataProcessingParameters: {
        [key: string]: DataProcessingParameters;
    };

    knowledgeBaseParameters: {
        [key: string]: KnowledgeBaseParameters;
    };

    pollyDefaultParameters: {
        voiceId: string;
        languageCode: string;
        engine: string;
    };

    transcribeDefaultParameters: {
        languageCode: string;
    };

    supportedModels: Record<string, string>;

    toolRegistry: Tool[];

    mcpServerRegistry: McpServer[];

    ingestionLambdaProps: IngestionLambdaProps;

    agentCoreObservability?: ObservabilityProps;
}
