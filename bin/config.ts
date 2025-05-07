/* Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import * as cdk from "aws-cdk-lib";
import { existsSync, readFileSync } from "fs";
import { ActionGroupName, ChunkingStrategyType, SystemConfig } from "../lib/shared/types";

export function getConfig(): SystemConfig {
    if (existsSync("./bin/config.json")) {
        return JSON.parse(readFileSync("./bin/config.json").toString("utf8")) as SystemConfig;
    }
    return {
        prefix: "dev",
        enableGeoRestrictions: false,
        allowedGeoRegions: [],
        dataProcessingParameters: {
            default: {
                inputPrefix: "inputs",
                dataSourcePrefix: "knowledge-base-data-source",
                processingPrefix: "processing",
                stagingMidfix: "input",
                transcribeMidfix: "transcribe",
                languageCode: "en-US",
            },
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
                dataProcessings: new Set(["default"]),
                description: "Knowledge Base for searching helpful information.",
            },
        },

        agentParameters: {
            default: {
                actionGroups: [ActionGroupName.DATETIME],
                knowledgeBases: ["default"],
                orchestratingModelId: "anthropic.claude-3-haiku-20240307-v1:0",
                crossRegion: "us",
                instruction:
                    "You are a helpful assistant that answers questions " +
                    "based on the provided Knowledge Bases and Action Group functions. " +
                    "Always use markdown when generating a response!",
            },
        },

        inferenceConfig: {
            knowledgeBaseId: "XXX", // to be replaced at construct time
            modelArn: `arn:${cdk.Aws.PARTITION}:bedrock:${cdk.Aws.REGION}::foundation-model/anthropic.claude-3-haiku-20240307-v1:0`,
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

        predefinedQuestions: [
            "What are your capabilities ?",
            "What databases do you have access to?",
            "What is the time in Paris ?",
        ],
    };
}

export const config: SystemConfig = getConfig();
