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

export interface AgentConfigurationData {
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
    name: string;
}
