/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of `Generative AI` backend construct
*/
import * as cdk from "aws-cdk-lib";
import * as appsync from "aws-cdk-lib/aws-appsync";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as sns from "aws-cdk-lib/aws-sns";
import * as sqs from "aws-cdk-lib/aws-sqs";

import { Construct } from "constructs";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix, createLambda } from "../shared/utils";
import { NagSuppressions } from "cdk-nag";

interface GenAIConstructProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly sessionsTable: dynamodb.Table;
    readonly byUserIdIndex: string;
    readonly messagesTopic: sns.Topic;
    readonly knowledgeBases: bedrock.VectorKnowledgeBase[];
    readonly agents: bedrock.Agent[];
    readonly api: appsync.GraphqlApi;
}

export class GenAIInterface extends Construct {
    public readonly ingestionQueue: sqs.Queue;

    constructor(scope: Construct, id: string, props: GenAIConstructProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        const bedrockPolicyStatements = [
            new iam.PolicyStatement({
                actions: ["bedrock:RetrieveAndGenerate", "bedrock:Retrieve"],
                resources: props.knowledgeBases.map((x) => x.knowledgeBaseArn),
            }),
            new iam.PolicyStatement({
                actions: ["bedrock:InvokeAgent"],
                resources: props.agents.map(
                    (x) =>
                        `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:` +
                        `agent-alias/${x.agentId}/TSTALIASID`
                ),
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
        const sampleFunction = createLambda(this, {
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
            sampleFunction.addToRolePolicy(statement);
        });
        props.sessionsTable.grantReadWriteData(sampleFunction);
        props.messagesTopic.grantPublish(sampleFunction);
        props.api.grantMutation(sampleFunction);

        const dlq = new sqs.Queue(this, "BedrockIngestionQueue-DLQ", {
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            queueName: `${prefix}-bedrockIngestionQueue-dlq`,
        });
        const queue = new sqs.Queue(this, "BedrockIngestionQueue", {
            enforceSSL: true,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            deadLetterQueue: {
                queue: dlq,
                maxReceiveCount: 3,
            },
            visibilityTimeout: cdk.Duration.minutes(lambdaTimeout * 6),
        });
        queue.grantConsumeMessages(sampleFunction);
        sampleFunction.addEventSource(
            new lambdaEventSources.SqsEventSource(queue, {
                reportBatchItemFailures: true,
            })
        );

        this.ingestionQueue = queue;

        NagSuppressions.addResourceSuppressions(
            sampleFunction,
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
            true
        );
    } // end of constructor
}
