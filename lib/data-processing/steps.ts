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
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as targets from "aws-cdk-lib/aws-events-targets";

import { Construct } from "constructs";
import { generatePrefix, createLambda, createQueue } from "../shared/utils";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { NagSuppressions } from "cdk-nag";


/**
 * Properties for the SfnSteps construct
 * @interface SfnStepsProps
 * @property {Shared} shared - Shared resources and configurations
 * @property {SystemConfig} config - CDK configuration parameters and settings
 * @property {s3.Bucket} dataBucket - S3 bucket for storing data files
 * @property {dynamodb.Table} documentTable - DynamoDB table for document metadata
 */
interface SfnStepsProps {
    shared: Shared;
    config: SystemConfig;
    dataBucket: s3.Bucket;
    documentTable: dynamodb.Table;
}

/**
 * SfnSteps class represents a construct for managing AWS Step Functions workflow steps
 * and associated resources for data processing and transcription.
 *
 * @class SfnSteps
 * @extends {Construct}
 *
 * @property {sqs.Queue} startPipeQueue - Queue to trigger the start of the pipeline
 * @property {lambda.Function} funcAddRecord - Lambda function to add records to DynamoDB
 * @property {lambda.Function} funcCreateMetadataFile - Lambda function to create metadata files
 * @property {sqs.Queue} queueTranscribeStart - Queue to trigger transcription jobs
 * @property {sqs.Queue} queueTranscribeRead - Queue to process completed transcription jobs
 */
export class SfnSteps extends Construct {
    public readonly startPipeQueue: sqs.Queue;
    public readonly funcAddRecord: lambda.Function;
    public readonly funcCreateMetadataFile: lambda.Function;
    public readonly queueTranscribeStart: sqs.Queue;
    public readonly queueTranscribeRead: sqs.Queue;

    constructor(scope: Construct, id: string, props: SfnStepsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.funcAddRecord = createLambda(this, {
            name: `${prefix}-dataProcessing-addRecord`,
            asset: "add-record",
            handler: "index.handler",
            timeout: 1,
            memorySize: 128,
            shared: props.shared,
            envs: {
                "PREFIX": props.config.dataProcessing.inputPrefix,
                "TABLE_NAME": props.documentTable.tableName
            },
            dir: __dirname,
            createQueue: true,
        });
        props.documentTable.grantReadWriteData(this.funcAddRecord);
        props.dataBucket.grantRead(this.funcAddRecord);

        this.funcCreateMetadataFile = createLambda(this, {
            name: `${prefix}-dataProcessing-createMetadataFile`,
            asset: "create-metadata-file",
            handler: "index.handler",
            timeout: 1,
            memorySize: 128,
            shared: props.shared,
            envs: {
                "TABLE_NAME": props.documentTable.tableName,
                "DATA_SOURCE_PREFIX": props.config.dataProcessing.dataSourcePrefix,
            },
            dir: __dirname,
            createQueue: true,
        });
        props.documentTable.grantReadData(this.funcCreateMetadataFile);
        props.dataBucket.grantWrite(this.funcCreateMetadataFile);

        /* Transcribe - Start */
        this.queueTranscribeStart = createQueue(this,
            {
                maxReceiverCount: 3,
                visibilityTimeout: 3,
                name: `${prefix}-transcribeStart`
            }
        );
        this.queueTranscribeRead = createQueue(this,
            {
                maxReceiverCount: 3,
                visibilityTimeout: 3,
                name: `${prefix}-transcribeRead`
            }
        );
        const stack = cdk.Stack.of(this);
        const stackName = stack.stackName.toLowerCase()
        new events.Rule(this, "transcribe-rule", {
            ruleName: `${prefix}-transcribe-event-rule`,
            targets: [new targets.SqsQueue(this.queueTranscribeRead)],
            eventPattern: {
                source: ["aws.transcribe"],
                detailType: ["Transcribe Job State Change"],
                detail: {
                    TranscriptionJobStatus: ["COMPLETED", "FAILED"],
                    TranscriptionJobName: [
                        {
                            prefix: stackName,
                        },
                    ],
                },
            },
        });

        const funcStartTranscribe = createLambda(this, {
            name: `${prefix}-dataProcessing-startTranscribe`,
            asset: "transcribe-start",
            handler: "index.handler",
            timeout: 1,
            memorySize: 128,
            shared: props.shared,
            dir: __dirname,
            envs: {
                "STACK_NAME": stackName,
                "IN_PREFIX": props.config.dataProcessing.inputPrefix,
                "OUT_PREFIX": props.config.dataProcessing.extractedTextPrefix,
                "LANGUAGE_CODE": props.config.dataProcessing.languageCode,
                "TABLE_NAME": props.documentTable.tableName,
            }
        });
        props.dataBucket.grantReadWrite(funcStartTranscribe);
        props.documentTable.grantReadWriteData(funcStartTranscribe);

        funcStartTranscribe.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "transcribe:StartTranscriptionJob",
                    "transcribe:TagResource",
                ],
                resources: [
                    `arn:aws:transcribe:${stack.region}:${stack.account}:transcription-job/${stackName}-*`,
                ],
            })
        );
        // Delay intra-batch execution by 1 second to avoid throttling
        funcStartTranscribe.addEventSource(
            new eventsources.SqsEventSource(this.queueTranscribeStart, {
                batchSize: 1,
                maxBatchingWindow: cdk.Duration.seconds(1),
                reportBatchItemFailures: true,
            })
        );

        /* Transcribe Read */
        const funcReadTranscribe = createLambda(this, {
            name: `${prefix}-dataProcessing-readTranscribe`,
            asset: "transcribe-read",
            handler: "index.handler",
            timeout: 1,
            memorySize: 256,
            shared: props.shared,
            dir: __dirname,
            envs: {
                "STACK_NAME": stackName,
                "OUT_PREFIX": props.config.dataProcessing.extractedTextPrefix,
                "TABLE_NAME": props.documentTable.tableName,
            }
        });
        props.documentTable.grantReadWriteData(funcReadTranscribe);
        props.dataBucket.grantReadWrite(funcReadTranscribe);
        funcReadTranscribe.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["transcribe:GetTranscriptionJob"],
                resources: [
                    `arn:aws:transcribe:${stack.region}:${stack.account}:transcription-job/${stackName}-*`,
                ],
            })
        );

        funcReadTranscribe.addEventSource(
            new eventsources.SqsEventSource(this.queueTranscribeRead, {
                maxConcurrency: 10,
                reportBatchItemFailures: true,
            })
        );

        NagSuppressions.addResourceSuppressions(
            this.funcAddRecord,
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
        NagSuppressions.addResourceSuppressions(
            this.funcCreateMetadataFile,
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
        NagSuppressions.addResourceSuppressions(
            funcStartTranscribe,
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
        NagSuppressions.addResourceSuppressions(
            funcReadTranscribe,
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
    }
}
