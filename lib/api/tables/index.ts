/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
*/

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
    public readonly agentsTable: dynamodb.Table;
    public readonly agentCoreRuntimeTable: dynamodb.Table;
    public readonly agentCoreSummaryTable: dynamodb.Table;
    public readonly favoriteConfigurationTable: dynamodb.Table;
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

        // agents' table
        const agentTable = new dynamodb.Table(this, "AgentsTable", {
            tableName: `${prefix}-agentsTable`,
            partitionKey: {
                name: "AgentName",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "AgentVersion",
                type: dynamodb.AttributeType.NUMBER,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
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

        // temporary table --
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
        const favoriteCfgTable = new dynamodb.Table(this, "FavoriteConfiguration", {
            tableName: `${prefix}-favoriteConfigurationTable`,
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

        this.sessionsTable = sessionsTable;
        this.agentsTable = agentTable;
        this.favoriteConfigurationTable = favoriteCfgTable;
        this.agentCoreRuntimeTable = agentCoreRuntimeTable;
        this.agentCoreSummaryTable = agentCoreSummaryTable;
    }
}
