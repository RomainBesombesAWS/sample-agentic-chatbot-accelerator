// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";
import { generatePrefix } from "../shared/utils";
import { SystemConfig } from "../shared/types";

/**
 * Properties for initializing a VectorKnowledgeBase construct
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 */
interface VectorKnowledgeBaseProps {
    config: SystemConfig;
}

/**
 * A construct that creates and configures a DynamoDB table for storing inference configurations.
 *
 * The table uses ConfigName as the partition key and UserId as the sort key.
 * It includes a global secondary index "byUserId" to enable querying by user ID.
 *
 * The table is configured with:
 * - Pay per request billing
 * - AWS managed encryption
 * - Point-in-time recovery enabled
 * - Destroy removal policy
 */
export class InferenceConfiguration extends Construct {
    public readonly table: dynamodb.Table;

    constructor(scope: Construct, id: string, props: VectorKnowledgeBaseProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.table = new dynamodb.Table(this, "InferenceConfigurationTable", {
            tableName: `${prefix}-InferenceConfigurationTable`,
            partitionKey: {
                name: "ConfigName",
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
        this.table.addGlobalSecondaryIndex({
            indexName: "byUserId",
            partitionKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
        });
    }
}
