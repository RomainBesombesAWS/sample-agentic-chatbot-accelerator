/* Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of `Generative AI` backend construct
*/
import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as logs from "aws-cdk-lib/aws-logs";
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as path from "path";

import { Shared } from "../shared";
import { Construct } from "constructs";

interface GenAIConstructProps {
  readonly shared: Shared;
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

export class GenAIConstruct extends Construct {

    constructor(scope: Construct, id: string, props: GenAIConstructProps){
        super(scope, id);

        const bedrockPolicy = new iam.PolicyStatement({
            actions: [
              "bedrock:Converse",
              "bedrock:ConverseStream",
              "bedrock:InvokeModel",
              "bedrock:InvokeModelWithResponseStream",
            ],
            resources: ["*"],
          });

        const table = new dynamodb.Table(this, "SampleTable", {
          partitionKey: {name: "topic", type: dynamodb.AttributeType.STRING},
          sortKey: {name: "timestamp", type: dynamodb.AttributeType.STRING},
          billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
          removalPolicy: cdk.RemovalPolicy.DESTROY,
        });
        table.addGlobalSecondaryIndex({
          indexName: "ModelIndex",
          partitionKey: {name: "Model", type: dynamodb.AttributeType.STRING},
          sortKey: {name: "timestamp", type: dynamodb.AttributeType.STRING},
        });
        const sampleFunction = this.createLambda({
            name: "Sample-Bedrock-Call",
            asset: "sample",
            handler: "index.handler",
            timeout: 3,
            memorySize: 512,
            constructProps: props,
            envs: {
                ...props.shared.defaultEnvironmentVariables,
                TABLE_NAME: table.tableName,
            },
            nbConcurrentExec: 50,
        })
        sampleFunction.addToRolePolicy(bedrockPolicy);
        table.grantWriteData(sampleFunction);
    }   // end of constructor

    private createLambda(props: LambdaProps): lambda.Function{
        // The Lambda must have a DLQ to be DSR compliant
        const dlq = new sqs.Queue(this, `${props.name}-DLQ`, {
            queueName: `${props.name}-DLQ`,
            retentionPeriod: cdk.Duration.days(5),
            enforceSSL: true,
            encryption: sqs.QueueEncryption.SQS_MANAGED,
          });

          const lambdaFunc = new lambda.Function(this, props.name, {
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
            deadLetterQueue: dlq,
            deadLetterQueueEnabled: true,
          });
          dlq.grantSendMessages(lambdaFunc);

          return lambdaFunc;
    }
}