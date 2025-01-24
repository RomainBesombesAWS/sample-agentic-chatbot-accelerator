// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as path from "path";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3n from "aws-cdk-lib/aws-s3-notifications";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";

import { Construct } from "constructs";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";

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

        // step construct

        this.stateMachine = this.createStateMachine(
            prefix,
            "processData",
            { todo: "todo" },
            "todo"
        );


        // Permissions
        this.dataBucket.grantReadWrite(this.stateMachine);

        // Events
        this.dataBucket.addEventNotification(
            s3.EventType.OBJECT_CREATED,
            new s3n.SqsDestination(),   // todo add the good queue here
            { prefix: "TODO"}
        )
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

        return new sfn.StateMachine(this, `${prefix}-${name}-StateMachine`, {
            definitionBody: sfn.DefinitionBody.fromFile(
                path.join(__dirname, `./state-machines/${definitionId}.json`)
            ),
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
    private createDocumentTable(prefix: string, removalCondition: cdk.RemovalPolicy): dynamodb.Table {
        return new dynamodb.Table(this, "DataProcessingStateTable", {
            tableName: `${prefix}-document-state`,
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            partitionKey: {
                name: "documentId",
                type: dynamodb.AttributeType.STRING,
            },
            removalPolicy: removalCondition,
        })
    }
}
