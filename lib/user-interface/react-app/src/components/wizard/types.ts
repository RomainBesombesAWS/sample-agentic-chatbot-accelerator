// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
export interface KnowledgeBaseConfigurationData {
    knowledgeBaseId: string;
    modelArn: string;
    generationConfiguration: {
        inferenceConfig: {
            textInferenceConfig: {
                maxTokens: number;
                temperature: number;
                topP: number;
            };
        };
        promptTemplate?: {
            textPromptTemplate: string;
        };
    };
    retrievalConfiguration: {
        vectorSearchConfiguration: {
            numberOfResults: number;
            overrideSearchType?: "HYBRID" | "SEMANTIC";
        };
    };
    name: string;
}

export interface BedrockAgentConfigurationData {
    agentId: string;
    agentAliasId: string;
    knowledgeBaseConfigurations: Array<{
        knowledgeBaseId: string;
        retrievalConfiguration: {
            vectorSearchConfiguration: {
                numberOfResults: number;
                overrideSearchType?: "HYBRID" | "SEMANTIC";
            };
        };
    }>;
    streamingConfigurations?: {
        streamFinalResponse: boolean;
    };
    name: string;
}

export interface KnowledgeBaseCreationData {
    name: string;
    description: string;
    model: {
        id: string;
        precision: "FLOAT" | "BINARY";
        vectorSize: number;
    };
    dataSources: Array<{
        id: string;
        inputPrefix: string;
        dataSourcePrefix: string;
        description: string;
        chunkingProps: {
            type: "SEMANTIC" | "FIXED_SIZE" | "HIERARCHICAL" | "NONE";
            semanticChunkingProps?: {
                bufferSize: number;
                breakpointPercentileThreshold: number;
                maxTokens: number;
            };
            fixedChunkingProps?: {
                maxTokens: number;
                overlapPercentage: number;
            };
            hierarchicalChunkingProps?: {
                overlapTokens: number;
                maxParentTokenSize: number;
                maxChildTokenSize: number;
            };
        };
    }>;
}

export interface RunStrandsAgentConfiguration {
    name: string;
    value: {
        agentName: string;
        agentVersion: number;
        modelInferenceConfigurations: Record<
            string,
            {
                modelId: string;
                parameters: {
                    temperature: number;
                    maxTokens: number;
                    topP: number;
                };
            }
        >;
        conversationManager: "null" | "sliding_window" | "summarizing";
    };
}

export interface AgentTool {
    name: string;
    invokesSubAgent: boolean;
}

export interface AwsStrandsAgentConfiguration {
    agentName: string;
    instructions: string;
    tools: AgentTool[];
    toolParameters: {
        [toolName: string]: any;
    };
}
