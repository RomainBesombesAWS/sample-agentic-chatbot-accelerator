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


interface SfnStepsProps {
    shared: Shared;
    config: SystemConfig;
    dataBucket: s3.Bucket;
    documentTable: dynamodb.Table;
}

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
            timeout: 60,
            memorySize: 128,
            shared: props.shared,
            envs: {
                "PREFIX": props.config.dataProcessing.inputPrefix,
                "TABLE_NAME": props.documentTable.tableName
            },
            createQueue: true,
        });
        props.documentTable.grantReadWriteData(this.funcAddRecord);
        props.dataBucket.grantRead(this.funcAddRecord);

        this.funcCreateMetadataFile = createLambda(this, {
            name: `${prefix}-dataProcessing-createMetadataFile`,
            asset: "create-metadata-file",
            handler: "index.handler",
            timeout: 60,
            memorySize: 128,
            shared: props.shared,
            envs: {
                "TABLE_NAME": props.documentTable.tableName,
                "DATA_SOURCE_PREFIX": props.config.dataProcessing.dataSourcePrefix,
            },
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
                            prefix: prefix,
                        },
                    ],
                },
            },
        });

        const stack = cdk.Stack.of(this);
        const stackName = stack.stackName.toLowerCase()
        const funcStartTranscribe = createLambda(this, {
            name: `${prefix}-dataProcessing-startTranscribe`,
            asset: "transcribe-start",
            handler: "index.handler",
            timeout: 60,
            memorySize: 128,
            shared: props.shared,
            envs: {
                "STACK_NAME": stackName,
                "IN_PREFIX": props.config.dataProcessing.inputPrefix,
                "OUTPUT_PREFIX": props.config.dataProcessing.extractedTextPrefix,
                "LANGUAGE_CODE": props.config.dataProcessing.languageCode,
                "TABLE_NAME": props.documentTable.tableName,
            }
        });
        props.dataBucket.grantWrite(funcStartTranscribe);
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
            timeout: 60,
            memorySize: 256,
            shared: props.shared,
            envs: {
                "STACK_NAME": stackName,
                "OUTPUT_PREFIX": props.config.dataProcessing.extractedTextPrefix,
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
    }
}