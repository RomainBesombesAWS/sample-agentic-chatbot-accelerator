/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
*/

import { DynamoDBSeeder, Seeds } from "@cloudcomponents/cdk-dynamodb-seeder";
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";
import { SystemConfig } from "../../shared/types";
import { generatePrefix } from "../../shared/utils";

/**
 * Represents DynamoDB tables used by the chatbot application
 *
 * Creates and configures a DynamoDB table for storing chat sessions with the following:
 *  - Partition key: SessionId (String)
 *  - Sort key: UserId (String)
 */
export class ChatbotDynamoDBTables extends Construct {
    public readonly sessionsTable: dynamodb.Table;
    public readonly agentCoreRuntimeTable: dynamodb.Table;
    public readonly agentCoreSummaryTable: dynamodb.Table;
    public readonly favoriteRuntimeTable: dynamodb.Table;
    public readonly toolRegistryTable: dynamodb.Table;
    public readonly mcpServerRegistryTable: dynamodb.Table;
    public readonly byUserIdIndex: string = "byUserId";

    constructor(scope: Construct, id: string, config: SystemConfig) {
        super(scope, id);

        const prefix = generatePrefix(this);

        const sessionsTable = new dynamodb.Table(this, "DevSessionsTable", {
            tableName: `${prefix}-sessionsTable`,
            partitionKey: {
                name: "SessionId",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });

        sessionsTable.addGlobalSecondaryIndex({
            indexName: this.byUserIdIndex,
            partitionKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
        });

        const agentCoreRuntimeTable = new dynamodb.Table(this, "AgentCoreRuntimeCfgTable", {
            tableName: `${prefix}-agentCoreRuntimeCfgTable`,
            partitionKey: {
                name: "AgentName",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "CreatedAt",
                type: dynamodb.AttributeType.NUMBER,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });
        agentCoreRuntimeTable.addLocalSecondaryIndex({
            indexName: "byAgentNameAndVersion",
            sortKey: {
                name: "AgentRuntimeVersion",
                type: dynamodb.AttributeType.STRING,
            },
        });

        const agentCoreSummaryTable = new dynamodb.Table(this, "AgentCoreSummaryTable", {
            tableName: `${prefix}-agentCoreSummaryTable`,
            partitionKey: {
                name: "AgentName",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });

        // Favorite configurations Table
        const favoriteTable = new dynamodb.Table(this, "FavoriteRuntime", {
            tableName: `${prefix}-favoriteRuntimeTable`,
            partitionKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });

        // Tool registry table
        const toolRegistry = new dynamodb.Table(this, "ToolRegistry", {
            tableName: `${prefix}-toolRegistryTable`,
            partitionKey: {
                name: "ToolName",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });
        new DynamoDBSeeder(this, "ToolRegistrySeeder", {
            table: toolRegistry,
            seeds: Seeds.fromInline(
                config.toolRegistry.map((tool) => ({
                    ToolName: tool.name,
                    ToolDescription: tool.description,
                    InvokesSubAgent: tool.invokesSubAgent,
                })),
            ),
        });

        // MCP Server Registry table
        const mcpServerRegistry = new dynamodb.Table(this, "McpServerRegistry", {
            tableName: `${prefix}-mcpServerRegistryTable`,
            partitionKey: {
                name: "McpServerName",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });

        // console.log('MCP Server Registry config:', JSON.stringify(config.mcpServerRegistry, null, 2));
        new DynamoDBSeeder(this, "McpServerRegistrySeeder", {
            table: mcpServerRegistry,
            seeds: Seeds.fromInline(
                config.mcpServerRegistry.map((server) => ({
                    McpServerName: server.name,
                    McpUrl: server.mcpUrl,
                    //...(server.identityName && { IdentityName: server.identityName }), //ommitted if not provided in config
                    //...(server.runtimeID && { RuntimeID: server.runtimeID }), //ommitted if not provided in config
                    Description: server.description,
                })),
            ),
        });

        this.sessionsTable = sessionsTable;
        this.favoriteRuntimeTable = favoriteTable;
        this.agentCoreRuntimeTable = agentCoreRuntimeTable;
        this.agentCoreSummaryTable = agentCoreSummaryTable;
        this.toolRegistryTable = toolRegistry;
        this.mcpServerRegistryTable = mcpServerRegistry;
    }
}
