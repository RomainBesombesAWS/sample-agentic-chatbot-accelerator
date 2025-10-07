// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as path from "path";

import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as eventsources from "aws-cdk-lib/aws-lambda-event-sources";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";

import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { Shared } from "../shared";
import { DataProcessingParameters, SystemConfig } from "../shared/types";
import { createLambda, createQueue, DefaultMap, generatePrefix } from "../shared/utils";
import { SfnSteps } from "./steps";

/**
 * Properties for the DataProcessing construct
 * @interface DataProcessingProps
 * @property {Shared} shared - Shared resources and configurations used across the application
 * @property {SystemConfig} config - CDK configuration parameters and settings
 * @property {DataProcessingParameters} dataProcessing - Data Processing Parameters
 */
interface DataProcessingProps {
    readonly name: string;
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly dataProcessing: DataProcessingParameters;
}

/**
 * DataProcessing class that sets up infrastructure for processing data to make them ingestible to a knowledge base
 *
 * @export
 * @class DataProcessing
 * @extends {Construct}
 *
 * @property {string} name - Name of the Data Processing instantiation
 * @property {dynamodb.Table} _documentTable - static - DynamoDB table for storing document processing state
 * @property {s3.Bucket} _dataBucket - static - S3 bucket for storing input and processed data
 * @property {cdk.aws_sqs.Queue} _queueStartPipeline - static - Queue for data processing start
 */
export class DataProcessing extends Construct {
    public readonly name: string;
    public readonly s3InputEventRule: events.Rule;
    // singletons used for uniqueness
    public static _documentTable: dynamodb.Table;
    public static _dataBucket: s3.Bucket;
    public static _queueStartPipeline: cdk.aws_sqs.Queue;
    public static _dataSourcePrefixToInputPrefixes: DefaultMap<string, string[]>;

    constructor(scope: Construct, id: string, props: DataProcessingProps) {
        super(scope, id);

        const prefix = generatePrefix(scope);

        const dataBucket = DataProcessing.getOrCreateDataBucket(scope, prefix);
        const documentTable = DataProcessing.getOrCreateDocumentTable(scope, prefix);
        const queueStartPipeline = DataProcessing.getOrCreateStateMachineQueue(
            scope,
            props.shared,
            prefix,
            dataBucket,
            documentTable,
        );

        // S3 event trigger : one for each data processing pipeline
        this.s3InputEventRule = new events.Rule(this, `${prefix}-s3DataProcessing`, {
            ruleName: `${prefix}-${props.name}-s3DataProcessing`,
            eventPattern: {
                source: ["aws.s3"],
                detailType: ["Object Created", "Object Deleted"],
                detail: {
                    bucket: { name: [dataBucket.bucketName] },
                    object: { key: [{ prefix: `${props.dataProcessing.inputPrefix}/` }] },
                },
            },
        });

        const stack = cdk.Stack.of(this);

        this.s3InputEventRule.addTarget(
            new targets.SqsQueue(queueStartPipeline, {
                message: events.RuleTargetInput.fromObject({
                    bucket: events.EventField.fromPath("$.detail.bucket.name"),
                    key: events.EventField.fromPath("$.detail.object.key"),
                    s3RequestTimestamp: events.EventField.fromPath("$.time"),
                    etag: events.EventField.fromPath("$.detail.object.etag"),
                    detailType: events.EventField.fromPath("$.detail-type"),

                    prefixInput: props.dataProcessing.inputPrefix,
                    prefixDataSource: props.dataProcessing.dataSourcePrefix,
                    prefixProcessing: props.dataProcessing.processingPrefix,
                    midfixStaging: props.dataProcessing.stagingMidfix,
                    midfixTranscribe: props.dataProcessing.transcribeMidfix,
                    transcribeJobPrefix: stack.stackName
                        .toLowerCase()
                        .replace(/[^a-z0-9._-]+/g, "-"),
                    stackName: stack.stackName,
                    languageCode: props.dataProcessing.languageCode,
                }),
            }),
        );

        DataProcessing.addPair(
            props.dataProcessing.inputPrefix,
            props.dataProcessing.dataSourcePrefix,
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
    private static getOrCreateStateMachineQueue(
        scope: Construct,
        shared: Shared,
        prefix: string,
        dataBucket: s3.Bucket,
        documentTable: dynamodb.Table,
    ): cdk.aws_sqs.Queue {
        if (!this._queueStartPipeline) {
            const stack = cdk.Stack.of(scope);

            // step construct
            const steps = new SfnSteps(scope, "stepFunctionSteps", {
                shared: shared,
                prefix: prefix,
                dataBucket: dataBucket,
                documentTable: documentTable,
            });

            const substitutions = {
                lambdaReadTranscribe: steps.funcReadTranscribe.functionArn,
                tableDocumentProcessingState: documentTable.tableArn,
                lambdaCreateMetadataFile: steps.funcCreateMetadataFile.functionArn,
                lambdaReadJson: steps.funcReadJson.functionArn,
                lambdaPresentation2Pdf: steps.funcPresentation2Pdf.functionArn,
            };

            const name = "processData";
            const processingStateMachineLogGroup = new logs.LogGroup(
                scope,
                `${prefix}-${name}-LogGroup`,
                {
                    logGroupName: `/aws/${prefix}/states/${name}/logs`,
                    retention: logs.RetentionDays.ONE_MONTH,
                    removalPolicy: cdk.RemovalPolicy.DESTROY,
                },
            );

            const definitionId = "data-processing";
            const stateMachine = new sfn.StateMachine(scope, `${prefix}-${name}-StateMachine`, {
                definitionBody: sfn.DefinitionBody.fromFile(
                    path.join(__dirname, `./state-machines/${definitionId}.json`),
                ),
                definitionSubstitutions: substitutions,
                stateMachineName: `${prefix}-${name}`,
                logs: {
                    destination: processingStateMachineLogGroup,
                    level: sfn.LogLevel.ALL,
                },
                tracingEnabled: true,
            });

            // start pipeline
            const funcStartPipeline = createLambda(scope, {
                name: `${prefix}-dataProcessing-startPipeline`,
                asset: "pipeline-start",
                handler: "index.handler",
                timeout: 1,
                memorySize: 128,
                shared: shared,
                dir: __dirname,
                envs: {
                    STATE_MACHINE_ARN: stateMachine.stateMachineArn,
                },
            });
            this._queueStartPipeline = createQueue(scope, {
                name: `${prefix}-startPipeline`,
                maxReceiveCount: 3,
                visibilityTimeout: 3,
            });

            this._queueStartPipeline.addToResourcePolicy(
                new iam.PolicyStatement({
                    actions: ["sqs:SendMessage", "sqs:GetQueueAttributes", "sqs:GetQueueUrl"],
                    principals: [new iam.ServicePrincipal("events.amazonaws.com")],
                    conditions: {
                        ArnEquals: {
                            "aws:SourceArn": `arn:aws:events:${stack.region}:${stack.account}:rule/*`,
                        },
                    },
                    resources: [this._queueStartPipeline.queueArn],
                }),
            );

            funcStartPipeline.addEventSource(
                new eventsources.SqsEventSource(this._queueStartPipeline, {
                    batchSize: 20,
                    maxBatchingWindow: cdk.Duration.seconds(10),
                }),
            );

            // Permissions
            dataBucket.grantReadWrite(stateMachine);
            documentTable.grantReadWriteData(stateMachine);
            steps.funcCreateMetadataFile.grantInvoke(stateMachine);
            steps.funcReadTranscribe.grantInvoke(stateMachine);
            steps.funcReadJson.grantInvoke(stateMachine);
            steps.funcPresentation2Pdf.grantInvoke(stateMachine);
            stateMachine.addToRolePolicy(
                new iam.PolicyStatement({
                    actions: [
                        "transcribe:StartTranscriptionJob",
                        "transcribe:GetTranscriptionJob",
                        "transcribe:ListTranscriptionJobs",
                        "transcribe:TagResource",
                    ],
                    resources: [`arn:aws:transcribe:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:*`],
                }),
            );

            funcStartPipeline.addToRolePolicy(
                new iam.PolicyStatement({
                    actions: ["states:StartExecution"],
                    resources: [stateMachine.stateMachineArn],
                }),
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
                true,
            );

            NagSuppressions.addResourceSuppressions(
                stateMachine,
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
        }

        return this._queueStartPipeline;
    }

    /**
     * Creates an S3 bucket to host input and processed data with appropriate security settings and logging configuration
     *
     * @param prefix - The prefix to use for naming resources (e.g. stack name)
     * @returns {s3.Bucket} Configured S3 bucket with logging enabled
     *
     * @private
     */
    private static getOrCreateDataBucket(scope: Construct, prefix: string): s3.Bucket {
        if (!this._dataBucket) {
            const removalCondition = ["prod-", "prd-", "live-"].some((p) =>
                prefix.toLowerCase().startsWith(p.toLowerCase()),
            )
                ? cdk.RemovalPolicy.RETAIN
                : cdk.RemovalPolicy.DESTROY;
            const autoDeleteObjects = removalCondition === cdk.RemovalPolicy.DESTROY;

            const stack = cdk.Stack.of(scope);

            const loggingBucket = new s3.Bucket(scope, "logsDataBucket", {
                bucketName: `${prefix}-logging-data-${stack.region}-${stack.account}`,
                encryption: s3.BucketEncryption.S3_MANAGED,
                enforceSSL: true,
                versioned: true,
                removalPolicy: removalCondition,
                autoDeleteObjects: autoDeleteObjects,
            });
            this._dataBucket = new s3.Bucket(scope, "DataBucket", {
                bucketName: `${prefix}-data-${stack.region}-${stack.account}`,
                blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
                encryption: s3.BucketEncryption.S3_MANAGED,
                removalPolicy: removalCondition,
                autoDeleteObjects: autoDeleteObjects,
                enforceSSL: true,
                // Enable access logging
                serverAccessLogsBucket: loggingBucket,
                serverAccessLogsPrefix: `/aws/${prefix}/data-bucket/logs`,
                eventBridgeEnabled: true,
            });
        }
        return this._dataBucket;
    }

    /**
     * Creates a DynamoDB table to store document processing state information
     *
     * @param prefix - The prefix to use for naming resources (e.g. stack name)
     * @returns {dynamodb.Table} Configured DynamoDB table with documentId as partition key
     *
     * @private
     */
    private static getOrCreateDocumentTable(scope: Construct, prefix: string): dynamodb.Table {
        if (!this._documentTable) {
            const removalCondition = ["prod-", "prd-", "live-"].some((p) =>
                prefix.toLowerCase().startsWith(p.toLowerCase()),
            )
                ? cdk.RemovalPolicy.RETAIN
                : cdk.RemovalPolicy.DESTROY;

            this._documentTable = new dynamodb.Table(scope, "DataProcessingStateTable", {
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
        return this._documentTable;
    }

    private static addPair(inputPrefix: string, dataSourcePrefix: string) {
        if (!this._dataSourcePrefixToInputPrefixes) {
            this._dataSourcePrefixToInputPrefixes = new DefaultMap<string, string[]>(() => []);
        }
        this._dataSourcePrefixToInputPrefixes.get(dataSourcePrefix).push(inputPrefix);
    }
}
