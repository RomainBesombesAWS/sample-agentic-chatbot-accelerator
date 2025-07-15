// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
export interface ConfigurationData {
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
    };
    retrievalConfiguration: {
        vectorSearchConfiguration: {
            numberOfResults: number;
            overrideSearchType?: "HYBRID" | "SEMANTIC";
        };
    };
    name: string;
}
