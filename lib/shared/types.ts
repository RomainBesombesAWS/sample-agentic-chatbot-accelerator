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
/**
 * Configuration interface for the CDK deployment
 * @property prefix - Prefix string used for CDK deployment resources
 * @property enableGeoRestrictions - Flag to enable/disable geographic restrictions in Cloudfront
 * @property allowedGeoRegions - List of allowed geographic regions when restrictions are enabled
 * @property dataProcessing - Configuration for data processing
 * @property dataProcessing.inputPrefix - Prefix for input data location
 * @property dataProcessing.dataSourcePrefix - Prefix for data source location
 * @property dataProcessing.processingPrefix - Prefix for document processing and extracted text location
 * @property dataProcessing.stagingMidfix - Midfix for processing staging location
 * @property dataProcessing.transcribeMidfix - Midfix for processing transcribe location
 * @property dataProcessing.languageCode - Language code for text processing
 * @property chunkingStrategy - Configuration for text chunking strategy
 * @property embeddingModel - Configuration for the embedding model
 * @property embeddingModel.modelId - ID of the embedding model to use
 * @property embeddingModel.vectorDimension - Dimension of the embedding vectors
 * @property orchestratingModel - Configuration for the agent orchestration model
 * @property orchestratingModel.modelId - ID of the orchestration model
 * @property inferenceConfig - Configuration for inference
 * @property inferenceConfig.knowledgeBaseId - ID of the knowledge base
 * @property inferenceConfig.modelArn - ARN of the model to use
 * @property inferenceConfig.generationConfiguration - Configuration for text generation
 * @property inferenceConfig.retrievalConfiguration - Configuration for retrieval
 * @property inferenceConfig.name - Optional name for the inference configuration
 * @property guardrailParameters - Optional parameters for guardrails
 * @property guardrailParameters.version - name of guardrail version
 * @property guardrailParameters.relevanceThreshold - Threshold for relevance scoring
 * @property guardrailParameters.groundingThreshold - Threshold for grounding
 * @property pollyDefaultParameters - Default configuration for Amazon Polly text-to-speech
 * @property pollyDefaultParameters.voiceId - The voice ID to use for speech synthesis
 * @property pollyDefaultParameters.languageCode - The language code for speech synthesis
 * @property pollyDefaultParameters.engine - The engine type (standard or neural)
 * @property transcribeDefaultParameters - Default configuration for Amazon Transcribe
 * @property transcribeDefaultParameters.languageCode - The language code for speech transcription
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

    chunkingStrategy: ChunkingStrategyProps;

    embeddingModel: {
        modelId: string;
        vectorDimension: number;
    };

    orchestratingModel: {
        modelId: string;
    };

    inferenceConfig: {
        knowledgeBaseId: string;
        modelArn: string;
        generationConfiguration: GenerationConfiguration;
        retrievalConfiguration: RetrievalConfiguration;
        name?: string | null;
    };

    guardrailParameters?: {
        version: string;
        relevanceThreshold: number;
        groundingThreshold: number;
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
