/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/

import { VectorCollection } from "@cdklabs/generative-ai-cdk-constructs/lib/cdk-lib/opensearchserverless";
import * as cdk from "aws-cdk-lib";
import * as appsync from "aws-cdk-lib/aws-appsync";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as oss from "aws-cdk-lib/aws-opensearchserverless";
import * as s3 from "aws-cdk-lib/aws-s3";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { readFileSync } from "fs";
import { parse } from "graphql";
import * as path from "path";

import { DockerImageAsset } from "aws-cdk-lib/aws-ecr-assets";
import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";

export interface HttpApiBackendProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly userPool: cognito.UserPool;
    readonly sessionsTable: dynamodb.Table;
    readonly agentsTable: dynamodb.Table;
    readonly agentCoreRuntimeTable: dynamodb.Table;
    readonly favoriteCfgTable: dynamodb.Table;
    readonly byUserIdIndex: string;
    readonly api: appsync.GraphqlApi;
    readonly dataBucket: s3.Bucket;
    readonly configTable: dynamodb.Table;
    readonly predefinedQuestionsTable: dynamodb.Table;
    readonly dataPrivateBucket: s3.Bucket;
    readonly dataPrivateBucketAccessRole: iam.Role;
    readonly documentTable: dynamodb.Table;
    readonly kbInventoryTable: dynamodb.Table;
    readonly vectorCollection: VectorCollection;
    readonly kbRole: iam.IRole;
    readonly queueStartPipeline: cdk.aws_sqs.Queue;
    readonly agentCoreContainer: DockerImageAsset;
    agentCoreExecutionRole: iam.Role;
}

/**
 * HttpApiBackend class creates and manages the HTTP API infrastructure using AWS AppSync and Lambda.

 * This class sets up a Lambda function that serves as direct resolver for AppSync operations that use the Http protocol

 * @property appSyncLambdaResolver - The Lambda function that handles API requests
 */
export class HttpApiBackend extends Construct {
    readonly appSyncLambdaResolver: lambda.Function;

    constructor(scope: Construct, id: string, props: HttpApiBackendProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        const lambdaResolver = new lambda.Function(this, "HttpApiHandler", {
            functionName: `${prefix}-httpApiHandler`,
            code: props.shared.sharedCode.bundleWithLambdaAsset(
                path.join(__dirname, "./functions/http-api-handler"),
            ),
            handler: "index.handler",
            architecture: props.shared.lambdaArchitecture,
            layers: [
                props.shared.powerToolsLayer,
                props.shared.boto3Layer,
                props.shared.strandsLayer, // TODO - check if you remove this with better backend design
            ],
            logRetention: logs.RetentionDays.ONE_WEEK,
            memorySize: 512,
            environment: {
                ...props.shared.defaultEnvironmentVariables,
                SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
                AGENTS_TABLE_NAME: props.agentsTable.tableName,
                SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
                CONFIGURATION_TABLE_NAME: props.configTable.tableName,
                FAVORITE_CONFIGURATION_TABLE_NAME: props.favoriteCfgTable.tableName,
                ENV_PREFIX: props.config.prefix,
                DOCUMENT_TABLE_NAME: props.documentTable.tableName,
                KB_INVENTORY_TABLE_NAME: props.kbInventoryTable.tableName,
                KB_ROLE_ARN: props.kbRole.roleArn,
                COLLECTION_ID: props.vectorCollection.collectionId,
                DATA_BUCKET_ARN: props.dataBucket.bucketArn,
                PREDEFINED_QUESTIONS_TABLE_NAME: props.predefinedQuestionsTable.tableName,
                PRIVATE_DATA_BUCKET_ROLE_ARN: props.dataPrivateBucketAccessRole.roleArn,
                REGION_NAME: cdk.Aws.REGION,
                START_PIPELINE_QUEUE_ARN: props.queueStartPipeline.queueArn,
            },
            runtime: props.shared.pythonRuntime,
            timeout: cdk.Duration.minutes(15),
            tracing: lambda.Tracing.ACTIVE,
        });

        props.dataPrivateBucketAccessRole.assumeRolePolicy!.addStatements(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                principals: [new iam.ArnPrincipal(lambdaResolver.role!.roleArn)],
                actions: ["sts:TagSession", "sts:AssumeRole"],
            }),
        );

        lambdaResolver.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ["aoss:APIAccessAll"],
                resources: [props.vectorCollection.collectionArn],
            }),
        );
        lambdaResolver.addToRolePolicy(
            new iam.PolicyStatement({
                actions: ["iam:PassRole"],
                resources: [props.kbRole.roleArn],
            }),
        );

        lambdaResolver.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "events:PutRule",
                    "events:PutTargets",
                    "events:DeleteRule",
                    "events:ListTargetsByRule",
                    "events:RemoveTargets",
                    "events:TagResource",
                ],
                resources: [
                    `arn:aws:events:${cdk.Stack.of(this).region}:${cdk.Stack.of(this).account}:rule/*`,
                ],
            }),
        );

        new oss.CfnAccessPolicy(this, "ManageIndexPolicyFromLambda", {
            name: `${prefix}-pol-from-lambda`.substring(0, 32),
            type: "data",
            policy: JSON.stringify([
                {
                    Rules: [
                        {
                            Resource: [`index/${props.vectorCollection.collectionName}/*`],
                            Permission: [
                                "aoss:DescribeIndex",
                                "aoss:CreateIndex",
                                "aoss:DeleteIndex",
                                // "aoss:UpdateIndex",
                            ],
                            ResourceType: "index",
                        },
                        {
                            Resource: [`collection/${props.vectorCollection.collectionName}`],
                            Permission: ["aoss:DescribeCollectionItems"],
                            ResourceType: "collection",
                        },
                    ],
                    Principal: [lambdaResolver.role!.roleArn],
                    Description: "Accessing from Lambda function",
                },
            ]),
        });

        props.dataBucket.grantReadWrite(lambdaResolver);
        props.sessionsTable.grantReadWriteData(lambdaResolver);
        props.agentsTable.grantReadWriteData(lambdaResolver);
        props.configTable.grantReadWriteData(lambdaResolver);
        props.favoriteCfgTable.grantReadWriteData(lambdaResolver);
        props.predefinedQuestionsTable.grantReadData(lambdaResolver);
        props.documentTable.grantReadWriteData(lambdaResolver);
        props.kbInventoryTable.grantReadWriteData(lambdaResolver);
        lambdaResolver.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "bedrock:ListKnowledgeBases",
                    "bedrock:ListTagsForResource",
                    "bedrock:ListDataSources",
                    "bedrock:ListIngestionJobs",
                    "bedrock:GetDataSource",
                    "bedrock:CreateKnowledgeBase",
                    "bedrock:GetKnowledgeBase",
                    "bedrock:DeleteKnowledgeBase",
                    "bedrock:TagResource",
                    "bedrock:CreateDataSource",
                    "bedrock:DeleteDataSource",
                    "bedrock:StartIngestionJob",
                    "bedrock:ListAgents",
                    "bedrock:GetAgent",
                    "bedrock:GetAgentAlias",
                    "bedrock:ListAgentAliases",
                    "bedrock:ListAgentKnowledgeBases",
                ],
                resources: [
                    `arn:aws:bedrock:${cdk.Stack.of(this).region}:${cdk.Stack.of(this).account}:*`,
                ],
            }),
        );

        const schema = parse(readFileSync("lib/api/schema/schema.graphql", "utf8"));

        const functionDataSource = props.api.addLambdaDataSource(
            "proxyResolverFunction",
            lambdaResolver,
        );

        function addResolvers(operationType: string) {
            /* eslint-disable  @typescript-eslint/no-explicit-any */
            const fieldNames = (
                schema.definitions
                    .filter((x) => x.kind == "ObjectTypeDefinition")
                    .filter((y: any) => y.name.value == operationType)[0] as any
            ).fields.map((z: any) => z.name.value);
            /* eslint-enable  @typescript-eslint/no-explicit-any */

            for (const fieldName of fieldNames) {
                // These resolvers are added by the Realtime API
                if (fieldName == "sendQuery" || fieldName == "publishResponse") {
                    continue;
                }
                // These resolvers are directly added to DynamoDB data source
                if (
                    fieldName == "updateFavoriteConfiguration" ||
                    fieldName == "getFavoriteConfiguration"
                ) {
                    continue;
                }
                // These resolvers are handled by dedicated Lambda
                if (fieldName == "createAgentCoreRuntime") {
                    continue;
                }
                props.api.createResolver(`${fieldName}-resolver`, {
                    typeName: operationType,
                    fieldName: fieldName,
                    dataSource: functionDataSource,
                });
            }
        }

        addResolvers("Query");
        addResolvers("Mutation");

        const dynamoDataSource = props.api.addDynamoDbDataSource(
            "FavoriteCfgDataSource",
            props.favoriteCfgTable,
        );
        dynamoDataSource.createResolver("UpdateFavoriteCfgResolver", {
            typeName: "Mutation",
            fieldName: "updateFavoriteConfiguration",
            code: appsync.Code.fromAsset(
                path.join(
                    __dirname,
                    "functions/resolvers/favorite-configuration-resolvers/update.js",
                ),
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
        });
        dynamoDataSource.createResolver("GetFavoriteCfgResolver", {
            typeName: "Query",
            fieldName: "getFavoriteConfiguration",
            code: appsync.Code.fromAsset(
                path.join(__dirname, "functions/resolvers/favorite-configuration-resolvers/get.js"),
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
        });

        // Create Lambda resolver for creation of AgentCore Runtime

        // TODO - shall I reorganize code to avoid modifying this property
        props.agentCoreRuntimeTable.grantReadData(props.agentCoreExecutionRole);
        props.api.grantMutation(props.agentCoreExecutionRole, "publishResponse");

        const agentCoreRuntimeCreationResolver = new lambda.Function(
            this,
            "AgentCoreRuntimeCreationResolver",
            {
                functionName: `${prefix}-createAgentCoreRuntimeResolver`,
                code: props.shared.sharedCode.bundleWithLambdaAsset(
                    path.join(__dirname, "./functions/create-agentcore-runtime-handler"),
                ),
                handler: "index.handler",
                architecture: props.shared.lambdaArchitecture,
                layers: [props.shared.powerToolsLayer, props.shared.boto3Layer],
                logRetention: logs.RetentionDays.ONE_WEEK,
                memorySize: 128,
                environment: {
                    ...props.shared.defaultEnvironmentVariables,
                    CONTAINER_URI: props.agentCoreContainer.imageUri,
                    AGENT_CORE_RUNTIME_ROLE_ARN: props.agentCoreExecutionRole.roleArn,
                    AGENT_CORE_RUNTIME_TABLE: props.agentCoreRuntimeTable.tableName,
                    GRAPHQL_ENDPOINT: props.api.graphqlUrl,
                },
                runtime: props.shared.pythonRuntime,
                timeout: cdk.Duration.minutes(1),
                tracing: lambda.Tracing.ACTIVE,
            },
        );
        props.agentCoreRuntimeTable.grantWriteData(agentCoreRuntimeCreationResolver);

        // TODO - restrict permissions
        agentCoreRuntimeCreationResolver.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "*",
                    // "bedrock-agentcore:*",
                    // "bedrock-agentcore:CreateAgentRuntime",
                    // "bedrock-agentcore:CreateAgentRuntimeEndpoint",
                    // "bedrock-agentcore:ListAgentRuntimes",
                ],
                resources: [
                    "*",
                    // `arn:aws:bedrock-agentcore:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:runtime/*`,
                ],
            }),
        );
        const functionAgentCoreDataSource = props.api.addLambdaDataSource(
            "CreateAgentCoreRuntimeDataSource",
            agentCoreRuntimeCreationResolver,
            {
                name: `${prefix}-createAgentCoreRuntimeDataSource`,
            },
        );
        props.api.createResolver("createAgentCoreRuntime-resolver", {
            typeName: "Mutation",
            fieldName: "createAgentCoreRuntime",
            dataSource: functionAgentCoreDataSource,
        });

        this.appSyncLambdaResolver = lambdaResolver;

        // NagSuppressions.addResourceSuppressions(
        //     functionDataSource,
        //     [
        //         {
        //             id: "AwsSolutions-IAM5",
        //             reason: "IAM role implicitly created by CDK.",
        //         },
        //     ],
        //     true,
        // );
        [
            lambdaResolver,
            agentCoreRuntimeCreationResolver,
            functionAgentCoreDataSource,
            functionDataSource,
        ].forEach((element) => {
            NagSuppressions.addResourceSuppressions(
                element,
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
        });
    }
}
