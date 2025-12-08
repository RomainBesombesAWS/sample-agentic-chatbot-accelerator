// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import * as cdk from "aws-cdk-lib";
import { CfnOutput } from "aws-cdk-lib";
import { DockerImageAsset } from "aws-cdk-lib/aws-ecr-assets";
import * as iam from "aws-cdk-lib/aws-iam";
import { PolicyDocument, PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { Shared } from "../shared";

import * as path from "path";
import { generatePrefix, getTagConditions } from "../shared/utils";

interface LogosAgentCoreContainerProps {
    readonly shared: Shared;
}

export class LogosAgentCoreContainer extends Construct {
    public readonly imageAsset: DockerImageAsset;
    public readonly executionRole: Role;

    constructor(scope: Construct, id: string, props: LogosAgentCoreContainerProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        const imageAsset = new DockerImageAsset(this, "AgentCoreRepository", {
            assetName: `${prefix}-agent-core`,
            directory: path.join(__dirname, "docker"),
        });

        const executionRole = new Role(this, "AgentExecutionRole", {
            assumedBy: new ServicePrincipal("bedrock-agentcore.amazonaws.com"),
            roleName: `${prefix}-BedrockAgentCore-execution-role`,
            inlinePolicies: {
                AgentCorePolicy: new PolicyDocument({
                    statements: [
                        new PolicyStatement({
                            sid: "ECRImageAccess",
                            actions: ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"],
                            resources: [imageAsset.repository.repositoryArn],
                        }),
                        new PolicyStatement({
                            actions: ["logs:DescribeLogStreams", "logs:CreateLogGroup"],
                            resources: [
                                `arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/bedrock-agentcore/runtimes/*`,
                            ],
                        }),
                        new PolicyStatement({
                            actions: ["logs:DescribeLogGroups"],
                            resources: [
                                `arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:*`,
                            ],
                        }),
                        new PolicyStatement({
                            actions: ["logs:CreateLogStream", "logs:PutLogEvents"],
                            resources: [
                                `arn:aws:logs:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:log-group:/aws/bedrock-agentcore/runtimes/*:log-stream:*`,
                            ],
                        }),
                        new PolicyStatement({
                            sid: "ECRTokenAccess",
                            actions: ["ecr:GetAuthorizationToken"],
                            resources: ["*"],
                        }),
                        new PolicyStatement({
                            actions: [
                                "xray:PutTraceSegments",
                                "xray:PutTelemetryRecords",
                                "xray:GetSamplingRules",
                                "xray:GetSamplingTargets",
                            ],
                            resources: ["*"],
                        }),
                        new PolicyStatement({
                            actions: ["cloudwatch:PutMetricData"],
                            resources: ["*"],
                            conditions: {
                                StringEquals: {
                                    "cloudwatch:namespace": "bedrock-agentcore",
                                },
                            },
                        }),
                        new PolicyStatement({
                            sid: "GetAgentAccessToken",
                            actions: [
                                "bedrock-agentcore:GetWorkloadAccessToken",
                                "bedrock-agentcore:GetWorkloadAccessTokenForJWT",
                                "bedrock-agentcore:GetWorkloadAccessTokenForUserId",
                            ],
                            resources: [
                                `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:workload-identity-directory/default`,
                                `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:workload-identity-directory/default/workload-identity/*`,
                            ],
                        }),
                        new PolicyStatement({
                            sid: "BedrockModelInvocation",
                            actions: [
                                "bedrock:InvokeModel",
                                "bedrock:InvokeModelWithResponseStream",
                            ],
                            resources: [
                                "arn:aws:bedrock:*::foundation-model/*",
                                `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:*`,
                            ],
                        }),
                        new PolicyStatement({
                            sid: "RetrieveFromBedrockKB",
                            actions: ["bedrock:Retrieve", "bedrock:GetKnowledgeBase"],
                            resources: [
                                `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:*`,
                            ],
                            conditions: {
                                StringEquals: getTagConditions(this),
                            },
                        }),
                        new iam.PolicyStatement({
                            sid: "AgentCoreIRuntimeActions",
                            actions: [
                                "bedrock-agentcore:InvokeAgentRuntime",
                                "bedrock-agentcore:ListAgentRuntimes",
                                "bedrock-agentcore:InvokeAgentRuntimeForUser",
                            ],
                            resources: [
                                `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:runtime/*`,
                            ],
                        }),
                        new iam.PolicyStatement({
                            sid: "AgentCoreGatewayActions",
                            actions: [
                                "bedrock-agentcore:InvokeGateway"
                            ],
                            resources: [
                                `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:gateway/*`,
                            ],
                        }),
                        new iam.PolicyStatement({
                            sid: "AgentCoreMemoryActions",
                            actions: [
                                "bedrock-agentcore:ListEvents",
                                "bedrock-agentcore:GetMemory",
                                "bedrock-agentcore:CreateEvent",
                                "bedrock-agentcore:ListMemories",
                                "bedrock-agentcore:DeleteMemoryRecord",
                                "bedrock-agentcore:GetMemoryRecord",
                                "bedrock-agentcore:ListMemoryRecords",
                                "bedrock-agentcore:RetrieveMemoryRecords",
                            ],
                            resources: [
                                `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:memory/*`,
                            ],
                        }),
                    ],
                }),
            },
        });

        this.imageAsset = imageAsset;
        this.executionRole = executionRole;

        new CfnOutput(this, "AgentCoreImageUri", {
            value: this.imageAsset.imageUri,
            description: "AgentCore Docker image URI",
        });
        new CfnOutput(this, "AgentCoreExecutionRole", {
            value: this.executionRole.roleArn,
            description: "Agent Execution Role ARN",
        });

        NagSuppressions.addResourceSuppressions(
            executionRole,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "Wildcard permissions required for Bedrock AgentCore role management across accounts and regions",
                },
            ],
            true,
        );
    }
}
