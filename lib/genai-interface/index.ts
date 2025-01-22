/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of `Generative AI` backend construct
*/
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambdaEventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as logs from "aws-cdk-lib/aws-logs";
import * as path from "path";
import * as sns from "aws-cdk-lib/aws-sns";
import * as sqs from "aws-cdk-lib/aws-sqs";

import { Construct } from "constructs";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";

import { NagSuppressions } from "cdk-nag";

interface GenAIConstructProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly sessionsTable: dynamodb.Table;
    readonly byUserIdIndex: string;
    readonly messagesTopic: sns.Topic;
}

interface LambdaProps {
    readonly name: string;
    readonly asset: string;
    readonly handler: string;
    readonly timeout: number;
    readonly memorySize: number;
    readonly constructProps: GenAIConstructProps;
    readonly envs: Record<string, string>;
    readonly nbConcurrentExec: number;
}

export class GenAIInterface extends Construct {
    public readonly ingestionQueue: sqs.Queue;

    constructor(scope: Construct, id: string, props: GenAIConstructProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        const bedrockPolicy = new iam.PolicyStatement({
            actions: ["bedrock:InvokeModel", "bedrock:Retrieve"],
            resources: ["*"],
        });

        const lambdaTimeout = 3;
        const sampleFunction = this.createLambda(prefix, {
            name: `sampleBedrockCall`,
            asset: "sample",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            constructProps: props,
            envs: {
                ...props.shared.defaultEnvironmentVariables,
                SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
                SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
                MESSAGE_TOPIC_ARN: props.messagesTopic.topicArn,
            },
            nbConcurrentExec: 50,
        });
        sampleFunction.addToRolePolicy(bedrockPolicy);
        props.sessionsTable.grantReadWriteData(sampleFunction);
        props.messagesTopic.grantPublish(sampleFunction);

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

    private createLambda(prefix: string, props: LambdaProps): lambda.Function {
        const lambdaFunc = new lambda.Function(this, props.name, {
            functionName: `${prefix}-${props.name}`,
            handler: props.handler,
            code: props.constructProps.shared.sharedCode.bundleWithLambdaAsset(
                path.join(__dirname, `./functions/${props.asset}`)
            ),
            runtime: props.constructProps.shared.pythonRuntime,
            architecture: props.constructProps.shared.lambdaArchitecture,
            timeout: cdk.Duration.minutes(props.timeout),
            memorySize: props.memorySize,
            logRetention: logs.RetentionDays.ONE_WEEK,
            layers: [
                props.constructProps.shared.powerToolsLayer,
                props.constructProps.shared.boto3Layer,
            ],
            environment: props.envs,
            tracing: lambda.Tracing.ACTIVE,
        });

        return lambdaFunc;
    }
}
