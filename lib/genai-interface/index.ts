/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of `Generative AI` backend construct
*/
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import * as cdk from "aws-cdk-lib";
import * as appsync from "aws-cdk-lib/aws-appsync";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sns from "aws-cdk-lib/aws-sns";
import * as sqs from "aws-cdk-lib/aws-sqs";

import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { createLambda, generatePrefix, getTagConditions } from "../shared/utils";

interface GenAIConstructProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly sessionsTable: dynamodb.Table;
    readonly agentTable: dynamodb.Table;
    readonly byUserIdIndex: string;
    readonly messagesTopic: sns.Topic;
    readonly knowledgeBases: bedrock.VectorKnowledgeBase[];
    readonly api: appsync.GraphqlApi;
}

export class GenAIInterface extends Construct {
    public readonly bedrockIngestionQueue: sqs.Queue;
    public readonly strandsIngestionQueue: sqs.Queue;
    public readonly agentCoreIngestionQueue: sqs.Queue;

    constructor(scope: Construct, id: string, props: GenAIConstructProps) {
        super(scope, id);

        const prefix = generatePrefix(this);
        const account = cdk.Stack.of(this).account;

        const bedrockPolicyStatements = [
            new iam.PolicyStatement({
                actions: [
                    "bedrock:RetrieveAndGenerate",
                    "bedrock:Retrieve",
                    "bedrock:GetKnowledgeBase",
                ],
                resources: props.knowledgeBases.map((x) => x.knowledgeBaseArn),
            }),
            new iam.PolicyStatement({
                actions: ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
                resources: [
                    `arn:aws:bedrock:*::foundation-model/*`,
                    `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:inference-profile/*`,
                ],
            }),
            new iam.PolicyStatement({
                actions: ["bedrock:GetInferenceProfile"],
                resources: [
                    `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:inference-profile/*`,
                ],
            }),
            new iam.PolicyStatement({
                actions: ["bedrock:ApplyGuardrail", "bedrock:Rerank"],
                resources: ["*"],
            }),
        ];

        const lambdaTimeout = 3;
        const bedrockCallerFunction = createLambda(this, {
            name: `${prefix}-bedrockAgent-caller`,
            asset: "agent",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: props.shared,
            envs: {
                ...props.shared.defaultEnvironmentVariables,
                SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
                SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
                MESSAGE_TOPIC_ARN: props.messagesTopic.topicArn,
                ACCOUNT_ID: cdk.Stack.of(this).account,
                GRAPHQL_ENDPOINT: props.api.graphqlUrl,
            },
            dir: __dirname,
        });

        bedrockPolicyStatements.forEach((statement) => {
            bedrockCallerFunction.addToRolePolicy(statement);
        });
        props.sessionsTable.grantReadWriteData(bedrockCallerFunction);
        props.messagesTopic.grantPublish(bedrockCallerFunction);
        props.api.grantMutation(bedrockCallerFunction);

        const dlq = new sqs.Queue(this, "BedrockIngestionQueue-DLQ", {
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            queueName: `${prefix}-bedrockIngestionQueue-dlq`,
        });
        const queue = new sqs.Queue(this, "BedrockIngestionQueue", {
            enforceSSL: true,
            queueName: `${prefix}-bedrockIngestionQueue`,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            deadLetterQueue: {
                queue: dlq,
                maxReceiveCount: 3,
            },
            visibilityTimeout: cdk.Duration.minutes(lambdaTimeout * 6),
        });
        queue.grantConsumeMessages(bedrockCallerFunction);
        bedrockCallerFunction.addEventSource(
            new lambdaEventSources.SqsEventSource(queue, {
                reportBatchItemFailures: true,
            }),
        );

        // Strands agent Lambda
        const logsBucket = new s3.Bucket(this, "StrandsSessionManagerBucketLogs", {
            bucketName: `${prefix}-strands-session-manager-bucket-logs-${account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
            enforceSSL: true,
        });

        const strandsSessionBucket = new s3.Bucket(this, "StrandsSessionManagerBucket", {
            bucketName: `${prefix}-strands-session-manager-${account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
            enforceSSL: true,
            serverAccessLogsBucket: logsBucket,
        });

        const strandsDlq = new sqs.Queue(this, "StrandsIngestionQueue-DLQ", {
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            queueName: `${prefix}-strandsIngestionQueue-dlq`,
        });
        const strandsQueue = new sqs.Queue(this, "StrandsIngestionQueue", {
            enforceSSL: true,
            queueName: `${prefix}-strandsIngestionQueue`,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            deadLetterQueue: {
                queue: strandsDlq,
                maxReceiveCount: 3,
            },
            visibilityTimeout: cdk.Duration.minutes(lambdaTimeout * 6),
        });

        const invokeStrandsAgent = createLambda(this, {
            name: `${prefix}-invoke-strandsAgent`,
            asset: "strands-agent",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: props.shared,
            envs: {
                ...props.shared.defaultEnvironmentVariables,
                SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
                AGENTS_TABLE_NAME: props.agentTable.tableName,
                SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
                MESSAGE_TOPIC_ARN: props.messagesTopic.topicArn,
                ACCOUNT_ID: cdk.Stack.of(this).account,
                GRAPHQL_ENDPOINT: props.api.graphqlUrl,
                SESSION_MANAGER_BUCKET: strandsSessionBucket.bucketName,
            },
            layers: [props.shared.strandsLayer],
            dir: __dirname,
        });

        strandsQueue.grantConsumeMessages(invokeStrandsAgent);
        invokeStrandsAgent.addEventSource(
            new lambdaEventSources.SqsEventSource(strandsQueue, {
                reportBatchItemFailures: true,
            }),
        );
        bedrockPolicyStatements.forEach((statement) => {
            invokeStrandsAgent.addToRolePolicy(statement);
        });
        props.sessionsTable.grantReadWriteData(invokeStrandsAgent);
        props.agentTable.grantReadWriteData(invokeStrandsAgent);
        props.messagesTopic.grantPublish(invokeStrandsAgent);
        props.api.grantMutation(invokeStrandsAgent);
        strandsSessionBucket.grantReadWrite(invokeStrandsAgent);

        // Invoke Agent Core Runtime Lambda
        const agentCoreDlq = new sqs.Queue(this, "AgentCoreRuntimeIngestion-DLQ", {
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            queueName: `${prefix}-agentCoreIngestionQueue-dlq`,
        });
        const agentCoreQueue = new sqs.Queue(this, "AgentCoreRuntimeIngestion", {
            enforceSSL: true,
            queueName: `${prefix}-agentCoreIngestionQueue`,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            deadLetterQueue: {
                queue: agentCoreDlq,
                maxReceiveCount: 3,
            },
            visibilityTimeout: cdk.Duration.minutes(lambdaTimeout * 6),
        });

        const invokeAgentCoreRuntime = createLambda(this, {
            name: `${prefix}-invoke-agentCoreRuntime`,
            asset: "agent-core",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: props.shared,
            envs: {
                ...props.shared.defaultEnvironmentVariables,
                SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
                SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
                MESSAGE_TOPIC_ARN: props.messagesTopic.topicArn,
                ACCOUNT_ID: cdk.Stack.of(this).account,
            },
            dir: __dirname,
        });
        agentCoreQueue.grantConsumeMessages(invokeAgentCoreRuntime);
        props.sessionsTable.grantReadWriteData(invokeAgentCoreRuntime);
        invokeAgentCoreRuntime.addEventSource(
            new lambdaEventSources.SqsEventSource(agentCoreQueue, {
                reportBatchItemFailures: true,
            }),
        );
        props.messagesTopic.grantPublish(invokeAgentCoreRuntime);
        invokeAgentCoreRuntime.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "bedrock-agentcore:InvokeAgentRuntime",
                    "bedrock-agentcore:InvokeAgentRuntimeForUser",
                    "bedrock-agentcore:GetAgentRuntimeEndpoint",
                ],
                resources: [
                    `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:runtime/*`,
                ],
                conditions: {
                    StringEquals: getTagConditions(this),
                },
            }),
        );

        //
        this.bedrockIngestionQueue = queue;
        this.strandsIngestionQueue = strandsQueue;
        this.agentCoreIngestionQueue = agentCoreQueue;

        //
        [bedrockCallerFunction, invokeStrandsAgent, invokeAgentCoreRuntime].forEach((func) => {
            NagSuppressions.addResourceSuppressions(
                func,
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
        });
    } // end of constructor
}
