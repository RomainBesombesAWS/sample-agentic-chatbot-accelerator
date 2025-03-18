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
 * @property {lambda.Function} funcCreateMetadataFile - Lambda function to create metadata files
 * @property {lambda.Function} funcReadTranscribe - Lambda function read/parse the transcribe output to text
 */
export class SfnSteps extends Construct {
    public readonly funcCreateMetadataFile: lambda.Function;
    public readonly funcReadTranscribe: lambda.Function;

    constructor(scope: Construct, id: string, props: SfnStepsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.funcCreateMetadataFile = createLambda(this, {
            name: `${prefix}-dataProcessing-createMetadataFile`,
            asset: "create-metadata-file",
            handler: "index.handler",
            timeout: 1,
            memorySize: 128,
            shared: props.shared,
            envs: {
                TABLE_NAME: props.documentTable.tableName,
                DATA_SOURCE_PREFIX: props.config.dataProcessing.dataSourcePrefix,
            },
            dir: __dirname,
            createQueue: true,
        });
        props.documentTable.grantReadData(this.funcCreateMetadataFile);
        props.dataBucket.grantWrite(this.funcCreateMetadataFile);

        /* Transcribe read/parse*/
        this.funcReadTranscribe = createLambda(this, {
            name: `${prefix}-dataProcessing-readTranscribe`,
            asset: "transcribe-read",
            handler: "index.handler",
            timeout: 1,
            memorySize: 256,
            shared: props.shared,
            dir: __dirname,
            envs: {},
        });
        props.dataBucket.grantReadWrite(this.funcReadTranscribe);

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
            this.funcReadTranscribe,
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
