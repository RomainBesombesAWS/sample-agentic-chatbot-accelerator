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

interface TextInferenceConfiguration {
    maxTokens: number;
    temperature: number;
    topP: number;
}

interface GuardrailConfiguration {
    guardrailId: string;
    guardrailVersion: string;
}
interface InferenceConfiguration {
    textInferenceConfig: TextInferenceConfiguration;
}
interface GenerationConfiguration {
    inferenceConfig: InferenceConfiguration;
    guardrailConfiguration?: GuardrailConfiguration | null;
}

interface VectorSearchConfiguration {
    numberOfResults: number;
}

interface RetrievalConfiguration {
    vectorSearchConfiguration: VectorSearchConfiguration;
}

export interface GuardrailParameters {
    version: string;
    relevanceThreshold: number;
    groundingThreshold: number;
}

export interface KnowledgeBaseParameters {
    chunkingStrategy: ChunkingStrategyProps;

    embeddingModel: {
        modelId: string;
        vectorDimension: number;
    };
}

export enum ActionGroupName {
    DATETIME = "DATETIME",
}

export interface AgentParameters {
    actionGroups?: ActionGroupName[];
    knowledgeBases?: string[];
    orchestratingModelId: string;
}

/**
 * Configuration interface for the CDK deployment
 *
 * @property prefix - Prefix string used for naming resources
 * @property enableGeoRestrictions - Flag to enable geographic restrictions
 * @property allowedGeoRegions - List of allowed geographic regions
 * @property dataProcessing - Configuration for data processing
 *   - inputPrefix: Prefix for input data
 *   - dataSourcePrefix: Prefix for data source
 *   - processingPrefix: Prefix for processing
 *   - stagingMidfix: Midfix for staging
 *   - transcribeMidfix: Midfix for transcribe
 *   - languageCode: Language code for processing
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
 */

export interface SystemConfig {
    prefix: string;

    enableGeoRestrictions: boolean;

    allowedGeoRegions: string[];

    dataProcessing: {
        inputPrefix: string;
        dataSourcePrefix: string;
        processingPrefix: string;
        stagingMidfix: string;
        transcribeMidfix: string;
        languageCode: string;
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
}
