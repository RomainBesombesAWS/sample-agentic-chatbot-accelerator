// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as fs from "fs";
import * as path from "path";

import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as eventsources from "aws-cdk-lib/aws-lambda-event-sources";

import { Construct } from "constructs";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix, createLambda, createQueue } from "../shared/utils";
import { SfnSteps } from "./steps";
import { NagSuppressions } from "cdk-nag";

function processJoinOperations(obj: any): any {
    if (Array.isArray(obj)) {
        return obj.map((item: any) => processJoinOperations(item));
    } else if (typeof obj === "object" && obj !== null) {
        if (obj.hasOwnProperty("JOIN") && Array.isArray(obj.JOIN)) {
            // Process any nested JOIN operations in the array first
            const processedArray = obj.JOIN.map((item: any) => processJoinOperations(item));
            // Concatenate the array elements
            return processedArray.join("");
        }

        // Process all other objects recursively
        const result: any = {};
        for (const [key, value] of Object.entries(obj)) {
            result[key] = processJoinOperations(value);
        }
        return result;
    }
    return obj;
}

/**
 * Properties for the DataProcessing construct
 * @interface DataProcessingProps
 * @property {Shared} shared - Shared resources and configurations used across the application
 * @property {SystemConfig} config - CDK configuration parameters and settings
 */
interface DataProcessingProps {
    shared: Shared;
    config: SystemConfig;
}

/**
 * DataProcessing class that sets up infrastructure for processing data to make them ingestible to a knowledge base
 *
 * @export
 * @class DataProcessing
 * @extends {Construct}
 *
 * @property {dynamodb.Table} documentTable - DynamoDB table for storing document processing state
 * @property {s3.Bucket} dataBucket - S3 bucket for storing input and processed data
 * @property {sfn.StateMachine} stateMachine - Step Functions state machine for orchestrating the workflow
 */
export class DataProcessing extends Construct {
    public readonly documentTable: dynamodb.Table;
    public readonly dataBucket: s3.Bucket;
    public readonly stateMachine: sfn.StateMachine;

    constructor(scope: Construct, id: string, props: DataProcessingProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        const removalCondition = ["prod-", "prd-", "live-"].some((p) =>
            prefix.toLowerCase().startsWith(p.toLowerCase())
        )
            ? cdk.RemovalPolicy.RETAIN
            : cdk.RemovalPolicy.DESTROY;
        this.dataBucket = this.createDataBucket(prefix, removalCondition);
        this.documentTable = this.createDocumentTable(prefix, removalCondition);

        // S3 event trigger
        const s3InputEventRule = new events.Rule(this, `${prefix}-s3-event-rule`, {
            eventPattern: {
                source: ["aws.s3"],
                detailType: ["Object Created", "Object Deleted"],
                detail: {
                    bucket: { name: [this.dataBucket.bucketName] },
                    object: { key: [{ prefix: `${props.config.dataProcessing.inputPrefix}/` }] },
                },
            },
        });

        // step construct
        const steps = new SfnSteps(this, "stepFunctionSteps", {
            shared: props.shared,
            config: props.config,
            dataBucket: this.dataBucket,
            documentTable: this.documentTable,
        });
        const stack = cdk.Stack.of(this);
        this.stateMachine = this.createStateMachine(
            prefix,
            "processData",
            {
                lambdaReadTranscribe: steps.funcReadTranscribe.functionArn,
                tableDocumentProcessingState: this.documentTable.tableArn,
                lambdaCreateMetadataFile: steps.funcCreateMetadataFile.functionArn,
                prefixDataSource: props.config.dataProcessing.dataSourcePrefix,
                prefixProcessing: props.config.dataProcessing.processingPrefix,
                midfixStaging: props.config.dataProcessing.stagingMidfix,
                midfixTranscribe: props.config.dataProcessing.transcribeMidfix,
                transcribeJobPrefix: stack.stackName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-"),
                stackName: stack.stackName,
                languageCode: props.config.dataProcessing.languageCode,
            },
            "data-processing"
        );

        // start pipeline
        const funcStartPipeline = createLambda(this, {
            name: `${prefix}-dataProcessing-startPipeline`,
            asset: "pipeline-start",
            handler: "index.handler",
            timeout: 1,
            memorySize: 128,
            shared: props.shared,
            dir: __dirname,
            envs: {
                STATE_MACHINE_ARN: this.stateMachine.stateMachineArn,
                PREFIX_INPUT: props.config.dataProcessing.inputPrefix,
            },
        });
        const queueStartPipeline = createQueue(this, {
            name: `${prefix}-startPipeline`,
            maxReceiveCount: 3,
            visibilityTimeout: 3,
        });

        funcStartPipeline.addEventSource(
            new eventsources.SqsEventSource(queueStartPipeline, {
                batchSize: 20,
                maxBatchingWindow: cdk.Duration.minutes(1),
            })
        );

        s3InputEventRule.addTarget(
            new targets.SqsQueue(queueStartPipeline, {
                message: events.RuleTargetInput.fromEventPath("$"),
            })
        );

        // Permissions
        this.dataBucket.grantReadWrite(this.stateMachine);
        this.documentTable.grantReadWriteData(this.stateMachine);
        steps.funcCreateMetadataFile.grantInvoke(this.stateMachine);
        steps.funcReadTranscribe.grantInvoke(this.stateMachine);
        // this.stateMachine.grantExecution(funcStartPipeline);
        this.stateMachine.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "transcribe:StartTranscriptionJob",
                    "transcribe:GetTranscriptionJob",
                    "transcribe:ListTranscriptionJobs",
                    "transcribe:TagResource",
                ],
                resources: [`arn:aws:transcribe:${stack.region}:${stack.account}:*`],
            })
        );

        funcStartPipeline.addToRolePolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["states:StartExecution"],
                resources: [this.stateMachine.stateMachineArn],
            })
        );

        NagSuppressions.addResourceSuppressions(
            funcStartPipeline,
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
            this.stateMachine,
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

    /**
     * Creates a Step Functions state machine with logging and tracing enabled
     *
     * @param prefix - The prefix to use for naming resources (e.g. stack name)
     * @param name - Name of the state machine
     * @param substitutions - Key-value pairs for variable substitution in state machine definition
     * @param definitionId - Name of the JSON file containing state machine definition
     * @returns {sfn.StateMachine} Configured Step Functions state machine
     *
     * @private
     */
    private createStateMachine(
        prefix: string,
        name: string,
        substitutions: Record<string, string>,
        definitionId: string
    ): sfn.StateMachine {
        const processingStateMachineLogGroup = new logs.LogGroup(
            this,
            `${prefix}-${name}-LogGroup`,
            {
                logGroupName: `/aws/${prefix}/states/${name}/logs`,
                retention: logs.RetentionDays.ONE_MONTH,
                removalPolicy: cdk.RemovalPolicy.DESTROY,
            }
        );
        const definitionJson = JSON.parse(
            fs.readFileSync(path.join(__dirname, `./state-machines/${definitionId}.json`), "utf8")
        );

        const processedJson = processJoinOperations(definitionJson);

        return new sfn.StateMachine(this, `${prefix}-${name}-StateMachine`, {
            definitionBody: sfn.DefinitionBody.fromString(JSON.stringify(processedJson)),
            definitionSubstitutions: substitutions,
            stateMachineName: `${prefix}-${name}`,
            logs: {
                destination: processingStateMachineLogGroup,
                level: sfn.LogLevel.ALL,
            },
            tracingEnabled: true,
        });
    }

    /**
     * Creates an S3 bucket to host input and processed data with appropriate security settings and logging configuration
     *
     * @param prefix - The prefix to use for naming resources (e.g. stack name)
     * @param removalCondition - The removal policy to apply to the bucket (RETAIN or DESTROY)
     * @returns {s3.Bucket} Configured S3 bucket with logging enabled
     *
     * @private
     */
    private createDataBucket(prefix: string, removalCondition: cdk.RemovalPolicy): s3.Bucket {
        const stack = cdk.Stack.of(this);

        const loggingBucket = new s3.Bucket(this, "logsDataBucket", {
            bucketName: `${prefix}-logging-data-${stack.region}-${stack.account}`,
            encryption: s3.BucketEncryption.S3_MANAGED,
            enforceSSL: true,
            versioned: true,
            removalPolicy: removalCondition,
        });
        return new s3.Bucket(this, "DataBucket", {
            bucketName: `${prefix}-data-${stack.region}-${stack.account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            encryption: s3.BucketEncryption.S3_MANAGED,
            removalPolicy: removalCondition,
            enforceSSL: true,
            // Enable access logging
            serverAccessLogsBucket: loggingBucket,
            serverAccessLogsPrefix: `/aws/${prefix}/data-bucket/logs`,
            eventBridgeEnabled: true,
        });
    }

    /**
     * Creates a DynamoDB table to store document processing state information
     *
     * @param prefix - The prefix to use for naming resources (e.g. stack name)
     * @param removalCondition - The removal policy to apply to the table (RETAIN or DESTROY)
     * @returns {dynamodb.Table} Configured DynamoDB table with documentId as partition key
     *
     * @private
     */
    private createDocumentTable(
        prefix: string,
        removalCondition: cdk.RemovalPolicy
    ): dynamodb.Table {
        return new dynamodb.Table(this, "DataProcessingStateTable", {
            tableName: `${prefix}-document-state`,
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            partitionKey: {
                name: "DocumentId",
                type: dynamodb.AttributeType.STRING,
            },
            removalPolicy: removalCondition,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });
    }
}
