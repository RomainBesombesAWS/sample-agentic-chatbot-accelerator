/* Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import { existsSync, readFileSync } from "fs";
import * as yaml from "js-yaml";
import { ChunkingStrategyType, SystemConfig } from "../lib/shared/types";

export function getConfig(): SystemConfig {
    if (existsSync("./bin/config.yaml")) {
        const yamlContent = readFileSync("./bin/config.yaml", "utf8");
        return yaml.load(yamlContent, { schema: yaml.CORE_SCHEMA }) as SystemConfig;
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

        pollyDefaultParameters: {
            voiceId: "Danielle",
            languageCode: "en-US",
            engine: "neural",
        },

        transcribeDefaultParameters: {
            languageCode: "en-US",
        },

        supportedModels: {
            "Claude Haiku 3.5": "[REGION-PREFIX].anthropic.claude-3-5-haiku-20241022-v1:0",
            "Claude Sonnet 4.0": "[REGION-PREFIX].anthropic.claude-sonnet-4-20250514-v1:0",
            "Claude Haiku 4.5": "[REGION-PREFIX].anthropic.claude-haiku-4-5-20251001-v1:0",
            "Nova Micro": "[REGION-PREFIX].amazon.nova-micro-v1:0",
            "Nova Lite": "[REGION-PREFIX].amazon.nova-lite-v1:0",
            "Nova Pro": "[REGION-PREFIX].amazon.nova-pro-v1:0",
            "Nova Premier": "[REGION-PREFIX].amazon.nova-premier-v1:0",
        },

        toolRegistry: [
            {
                name: "get_current_time",
                description:
                    "Get the current date and time in the specified timezone. Helpful when user refers to relative time (yesterday, today, this year, now, etc.)",
                invokesSubAgent: false,
            },
            {
                name: "invoke_subagent",
                description:
                    "Invoke a sub-agent to handle specialized tasks or domain-specific queries that require dedicated processing",
                invokesSubAgent: true,
            },
        ],

        mcpServerRegistry: [
            // Example MCP server configuration
            // Uncomment and modify to add MCP servers
            // {
            //     name: "example_mcp_server",
            //     mcpUrl: "https://example.com/mcp",
            //     identityName: "example_identity",
            //     description: "Example MCP server for demonstration",
            //     runtimeID: "runtime_001",
            // },
            {
                name: "mcp_server_iam",
                mcpUrl: 
                    "https://bedrock-agentcore.us-east-1.amazonaws.com/runtimes/arn%3Aaws%3Abedrock-agentcore%3Aus-east-1%3A207567795090%3Aruntime%2Fmcp_server_iam-K0VJjIGNxs/invocations?qualifier=DEFAULT",
                // identityName: "example_identity",
                description: "Example MCP server for demonstration",
                // runtimeID: "runtime_001",
            },
        ],

        ingestionLambdaProps: {
            timeoutInMinutes: 3,
            reservedConcurrency: 20,
        },

        agentCoreObservability: {
            enableTransactionSearch: true,
            indexingPercentage: 10,
        },
    };
}

export const config: SystemConfig = getConfig();
