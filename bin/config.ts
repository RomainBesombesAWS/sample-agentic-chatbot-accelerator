/* Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import { SystemConfig, ChunkingStrategyType, ActionGroupName } from "../lib/shared/types";
import { existsSync, readFileSync } from "fs";

export function getConfig(): SystemConfig {
    if (existsSync("./bin/config.json")) {
        return JSON.parse(readFileSync("./bin/config.json").toString("utf8")) as SystemConfig;
    }
    return {
        prefix: "dev",
        enableGeoRestrictions: false,
        allowedGeoRegions: [],
        dataProcessing: {
            inputPrefix: "inputs",
            dataSourcePrefix: "knowledge-base-data-source",
            processingPrefix: "processing",
            stagingMidfix: "input",
            transcribeMidfix: "transcribe",
            languageCode: "en-US",
        },

        guardrailParameters: {
            default: {
                version: "default",
                groundingThreshold: 0.7,
                relevanceThreshold: 0.7,
            },
        },

        knowledgeBaseParameters: {
            default: {
                chunkingStrategy: {
                    type: ChunkingStrategyType.HIERARCHICAL,
                    hierarchicalChunkingProps: {
                        overlapTokens: 60,
                        maxParentTokenSize: 1500,
                        maxChildTokenSize: 300,
                    },
                },
                embeddingModel: {
                    modelId: "amazon.titan-embed-text-v2:0",
                    vectorDimension: 1024,
                },
            },
            semantic: {
                chunkingStrategy: {
                    type: ChunkingStrategyType.SEMANTIC,
                    semanticChunkingProps: {
                        bufferSize: 0,
                        breakpointPercentileThreshold: 95,
                        maxTokens: 1000,
                    },
                },
                embeddingModel: {
                    modelId: "amazon.titan-embed-text-v2:0",
                    vectorDimension: 1024,
                },
            },
        },

        agentParameters: {
            default: {
                actionGroups: [ActionGroupName.DATETIME],
                knowledgeBases: ["default"],
                orchestratingModelId: "anthropic.claude-3-haiku-20240307-v1:0",
            },
            semantic: {
                actionGroups: [ActionGroupName.DATETIME],
                knowledgeBases: ["semantic"],
                orchestratingModelId: "anthropic.claude-3-haiku-20240307-v1:0",
            },
        },

        inferenceConfig: {
            knowledgeBaseId: "XXX", // to be replaced at construct time
            modelArn:
                "arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-3-haiku-20240307-v1:0",
            generationConfiguration: {
                inferenceConfig: {
                    textInferenceConfig: {
                        maxTokens: 1500,
                        temperature: 0.2,
                        topP: 0.999,
                    },
                },
            },
            retrievalConfiguration: {
                vectorSearchConfiguration: { numberOfResults: 10 },
            },
            name: "default",
        },

        pollyDefaultParameters: {
            voiceId: "Danielle",
            languageCode: "en-US",
            engine: "neural",
        },

        transcribeDefaultParameters: {
            languageCode: "en-US",
        },
    };
}

export const config: SystemConfig = getConfig();
