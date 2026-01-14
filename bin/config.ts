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
            inputPrefix: "inputs",
            dataSourcePrefix: "knowledge-base-data-source",
            processingPrefix: "processing",
            stagingMidfix: "input",
            transcribeMidfix: "transcribe",
            languageCode: "en-US",
        },

        knowledgeBaseParameters: {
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
            dataSourcePrefix: "knowledge-base-data-source",
            description: "Knowledge Base for searching helpful information.",
        },

        supportedModels: {
            "Claude Haiku 4.5": "[REGION-PREFIX].anthropic.claude-haiku-4-5-20251001-v1:0",
            "Claude Sonnet 4.5": "[REGION-PREFIX].anthropic.claude-sonnet-4-5-20250929-v1:0",
            "Nova 2 Lite": "[REGION-PREFIX].amazon.nova-2-lite-v1:0",
        },

        rerankingModels: {
            "Cohere Rerank 3.5": "cohere.rerank-v3-5:0",
            "Amazon Rerank 1.0": "amazon.rerank-v1:0",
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
            // {
            //     name: "mcp_server_runtime",
            //     mcpUrl: "https://bedrock-agentcore.{region_name}.amazonaws.com/runtimes/{runtime_arn}/invocations?qualifier={endpoint_name}",
            //     description: "Example MCP server deployed on Agentcore Runtime,
            // },
            // {
            //     name: "mcp_server_gateway",
            //     mcpUrl: "https://{gateway_id}.gateway.bedrock-agentcore.{region_name}.amazonaws.com/mcp",
            //     description: "Example MCP server deployed on Agentcore Gateway",
            // },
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
