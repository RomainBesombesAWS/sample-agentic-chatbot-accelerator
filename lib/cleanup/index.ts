// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------

import * as cdk from "aws-cdk-lib";
import { CustomResource, Duration } from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Provider } from "aws-cdk-lib/custom-resources";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import * as path from "path";
import { Shared } from "../shared";
import { generatePrefix, getTagConditions } from "../shared/utils";

export interface CleanupProps {
    shared: Shared;
    kbInventoryTable: dynamodb.Table;
    knowledgeBases?: { [key: string]: any };
}

export class Cleanup extends Construct {
    public readonly customResource: CustomResource;

    constructor(scope: Construct, id: string, props: CleanupProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        // Extract CDK knowledge base IDs to preserve them during cleanup
        const cdkKnowledgeBaseIds = props.knowledgeBases
            ? Object.values(props.knowledgeBases)
                  .map((kb) => kb.knowledgeBase.knowledgeBaseId)
                  .join(",")
            : "";

        // Extract exact CDK EventBridge rule names from knowledge base constructs
        // These are the s3DataSource rules that should be preserved
        const cdkRuleNames: string[] = [];
        if (props.knowledgeBases) {
            Object.values(props.knowledgeBases).forEach((kb) => {
                // Collect all EventBridge rule names from each knowledge base
                kb.s3DataSourceRules.forEach((rule: any) => {
                    if (rule.ruleName) {
                        cdkRuleNames.push(rule.ruleName);
                    }
                });
            });
        }

        const cdkRuleNamesStr = cdkRuleNames.join(",");

        // Lambda function that runs cleanup logic on stack deletion
        const tags = getTagConditions(this);
        const transformedTags = Object.fromEntries(
            Object.entries(tags).map(([key, value]) => [
                key.replace("aws:ResourceTag/", ""),
                value,
            ]),
        );

        const cleanupLambda = new lambda.Function(this, "CleanupLambda", {
            runtime: props.shared.pythonRuntime,
            functionName: `${prefix}-cleanCustomResources`,
            handler: "index.handler",
            code: lambda.Code.fromAsset(path.join(__dirname, "functions", "cleanup-handler")),
            timeout: Duration.minutes(15),
            environment: {
                KB_INVENTORY_TABLE: props.kbInventoryTable.tableName,
                CDK_KNOWLEDGE_BASE_IDS: cdkKnowledgeBaseIds,
                CDK_RULE_NAMES: cdkRuleNamesStr,
                STACK_TAG: transformedTags.Stack || "_logos",
                ENVIRONMENT_TAG: transformedTags.Environment || "_tag",
            },
            layers: [props.shared.boto3Layer, props.shared.powerToolsLayer],
            tracing: lambda.Tracing.ACTIVE,
        });

        props.kbInventoryTable.grantReadData(cleanupLambda);

        // Add permissions for Bedrock knowledge base cleanup
        // Restricted to resources tagged with "logos"
        cleanupLambda.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "bedrock:DeleteKnowledgeBase",
                    "bedrock:DeleteDataSource",
                    "bedrock:GetKnowledgeBase",
                    "bedrock:ListDataSources",
                ],
                resources: [`arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:*`],
                conditions: {
                    StringEquals: getTagConditions(this),
                },
            }),
        );

        cleanupLambda.role!.addManagedPolicy(
            iam.ManagedPolicy.fromAwsManagedPolicyName("BedrockAgentCoreFullAccess"),
        );

        // cleanupLambda.addToRolePolicy(
        //     new iam.PolicyStatement({
        //         effect: iam.Effect.ALLOW,
        //         actions: [
        //             "bedrock-agentcore:ListAgentRuntimes",
        //             "bedrock-agentcore:ListTagsForResource",
        //             "bedrock-agentcore:DeleteAgentRuntime",
        //             "bedrock-agentcore:DeleteAgentRuntimeEndpoint",
        //         ],
        //         resources: [
        //             `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:runtime/*`,
        //         ],
        //         conditions: {
        //             StringEquals: getTagConditions(this),
        //         },
        //     }),
        // );

        // Add permissions for EventBridge rule cleanup
        // Restricted to resources tagged with "Logos"
        cleanupLambda.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "events:DeleteRule",
                    "events:RemoveTargets",
                    "events:ListTargetsByRule",
                    "events:DescribeRule",
                ],
                resources: [`arn:aws:events:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:rule/*`],
                conditions: {
                    StringEquals: getTagConditions(this),
                },
            }),
        );

        // Custom resource provider
        const provider = new Provider(this, "CleanupProvider", {
            onEventHandler: cleanupLambda,
        });

        // Custom resource that triggers the Lambda
        this.customResource = new CustomResource(this, "CleanupResource", {
            serviceToken: provider.serviceToken,
        });

        // Add dependencies to ensure cleanup runs before tables are deleted
        // This prevents race conditions during stack destruction
        this.customResource.node.addDependency(props.kbInventoryTable);

        NagSuppressions.addResourceSuppressions(
            cleanupLambda,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
                {
                    id: "AwsSolutions-IAM5",
                    reason: "IAM role implicitly created by CDK.",
                },
            ],
            true,
        );
        NagSuppressions.addResourceSuppressions(
            provider,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
                {
                    id: "AwsSolutions-IAM5",
                    reason: "IAM role implicitly created by CDK.",
                },
            ],
            true,
        );

        const stack = cdk.Stack.of(this);
        NagSuppressions.addResourceSuppressionsByPath(
            stack,
            [`/${stack}/Cleanup/CleanupProvider/framework-onEvent/Resource`],
            [
                {
                    id: "AwsSolutions-L1",
                    reason: "Lambda implicitly created by DynamoDBSeeder.",
                },
            ],
        );
    }
}
