// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------

import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as eventsources from "aws-cdk-lib/aws-lambda-event-sources";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as path from "path";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as targets from "aws-cdk-lib/aws-events-targets";

import { Construct } from "constructs";
import { generatePrefix } from "../shared/utils";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";


interface SfnStepsProps {
    shared: Shared;
    config: SystemConfig;
    dataBucket: s3.Bucket;
    documentTable: dynamodb.Table;
}

/**
 * Properties for configuring a Lambda function
 * @interface LambdaProps
 * @property {string} name - The name of the Lambda function
 * @property {string} asset - The path to the Lambda function code asset
 * @property {string} handler - The handler function name
 * @property {number} timeout - The function timeout in seconds
 * @property {number} memorySize - The function memory size in MB
 * @property {SfnStepsProps} constructProps - Shared construct properties
 * @property {Record<string,string>} envs - Environment variables for the function
 * @property {boolean} [createQueue] - Whether to create a dead-letter SQS queue for the function
 */
interface LambdaProps {
    readonly name: string;
    readonly asset: string;
    readonly handler: string;
    readonly timeout: number;
    readonly memorySize: number;
    readonly constructProps: SfnStepsProps;
    readonly envs: Record<string, string>;
    readonly createQueue?: boolean;
}

interface QueueProps {
    readonly name: string;
    readonly visibilityTimeout: number;
    readonly maxReceiverCount: number;
}


export class SfnSteps extends Construct {
    public readonly startPipeQueue: sqs.Queue;

    constructor(scope: Construct, id: string, props: SfnStepsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);
    }

    /**
     * Creates a Lambda function with optional dead-letter queue configuration
     *
     * @param props - Configuration properties for the Lambda function
     * @returns The created Lambda function
     */
    private createLambda(props: LambdaProps) {
        let dlq = undefined;
        if (props.createQueue === true) {
            dlq = new sqs.Queue(this, `${props.name}-dlq`, {
                queueName: `${props.name}-dlq`,
                retentionPeriod: cdk.Duration.days(3),
                enforceSSL: true,
                encryption: sqs.QueueEncryption.SQS_MANAGED,
            });
        }


        const lambdaFunc = new lambda.Function(this, props.name, {
            functionName: props.name,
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
            ],
            environment: props.envs,
            tracing: lambda.Tracing.ACTIVE,
            deadLetterQueue: dlq,
            deadLetterQueueEnabled: props.createQueue,
        });
        if (dlq) {
            dlq.grantSendMessages(lambdaFunc);
        }

        return lambdaFunc;
    }
}