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

import { Shared } from "../shared";
import { SystemConfig } from "../shared/types";
import { generatePrefix, getTagConditions } from "../shared/utils";

export interface HttpApiBackendProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly userPool: cognito.UserPool;
    readonly sessionsTable: dynamodb.Table;
    readonly favoriteRuntimeTable: dynamodb.Table;
    readonly toolRegistryTable: dynamodb.Table;
    readonly mcpServerRegistryTable: dynamodb.Table;
    readonly byUserIdIndex: string;
    readonly api: appsync.GraphqlApi;
    readonly dataBucket: s3.Bucket;
    readonly documentTable: dynamodb.Table;
    readonly kbInventoryTable?: dynamodb.Table;
    readonly vectorCollection?: VectorCollection;
    readonly kbRole?: iam.IRole;
    readonly queueStartPipeline: cdk.aws_sqs.Queue;
    readonly operationToExclude: string[];
}

export class HttpApiBackend extends Construct {
    readonly appSyncLambdaResolver: lambda.Function;

    constructor(scope: Construct, id: string, props: HttpApiBackendProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        const tags = getTagConditions(this);
        const transformedTags = Object.fromEntries(
            Object.entries(tags).map(([key, value]) => [
                key.replace("aws:ResourceTag/", ""),
                value,
            ]),
        );

        const logGroup = new logs.LogGroup(this, "HttpApiResolverLogGroup", {
            logGroupName: `/aws/lambda/${prefix}-httpApiResolver`,
            retention: logs.RetentionDays.ONE_WEEK,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
        });

        // Build environment variables, conditionally including KB-related values
        const environmentVariables: Record<string, string> = {
            ...props.shared.defaultEnvironmentVariables,
            SESSIONS_TABLE_NAME: props.sessionsTable.tableName,
            SESSIONS_BY_USER_ID_INDEX_NAME: props.byUserIdIndex,
            FAVORITE_CONFIGURATION_TABLE_NAME: props.favoriteRuntimeTable.tableName,
            TOOL_REGISTRY_TABLE: props.toolRegistryTable.tableName,
            MCP_SERVER_REGISTRY_TABLE: props.mcpServerRegistryTable.tableName,
            STACK_NAME: transformedTags.Stack || "logos",
            ENV_PREFIX: transformedTags.Environment || "_tag",
            DOCUMENT_TABLE_NAME: props.documentTable.tableName,
            DATA_BUCKET_ARN: props.dataBucket.bucketArn,
            REGION_NAME: cdk.Aws.REGION,
            START_PIPELINE_QUEUE_ARN: props.queueStartPipeline.queueArn,
        };

        if (props.kbInventoryTable) {
            environmentVariables.KB_INVENTORY_TABLE_NAME = props.kbInventoryTable.tableName;
        }
        if (props.kbRole) {
            environmentVariables.KB_ROLE_ARN = props.kbRole.roleArn;
        }
        if (props.vectorCollection) {
            environmentVariables.COLLECTION_ID = props.vectorCollection.collectionId;
        }

        const lambdaResolver = new lambda.Function(this, "HttpApiResolver", {
            functionName: `${prefix}-httpApiResolver`,
            code: props.shared.sharedCode.bundleWithLambdaAsset(
                path.join(__dirname, "./functions/http-api-handler"),
            ),
            handler: "index.handler",
            architecture: props.shared.lambdaArchitecture,
            layers: [props.shared.powerToolsLayer, props.shared.boto3Layer],
            logGroup: logGroup,
            memorySize: 512,
            environment: environmentVariables,
            runtime: props.shared.pythonRuntime,
            timeout: cdk.Duration.minutes(15),
            tracing: lambda.Tracing.ACTIVE,
        });

        // Add KB-related permissions only if KB resources exist
        if (props.vectorCollection) {
            lambdaResolver.addToRolePolicy(
                new iam.PolicyStatement({
                    actions: ["aoss:APIAccessAll"],
                    resources: [props.vectorCollection.collectionArn],
                }),
            );
        }
        if (props.kbRole) {
            lambdaResolver.addToRolePolicy(
                new iam.PolicyStatement({
                    actions: ["iam:PassRole"],
                    resources: [props.kbRole.roleArn],
                }),
            );
        }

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

        // Create OSS access policy only if vector collection exists
        if (props.vectorCollection) {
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
        }

        props.dataBucket.grantReadWrite(lambdaResolver);
        props.sessionsTable.grantReadWriteData(lambdaResolver);
        props.favoriteRuntimeTable.grantReadWriteData(lambdaResolver);
        props.toolRegistryTable.grantReadData(lambdaResolver);
        props.mcpServerRegistryTable.grantReadData(lambdaResolver);
        props.documentTable.grantReadWriteData(lambdaResolver);
        if (props.kbInventoryTable) {
            props.kbInventoryTable.grantReadWriteData(lambdaResolver);
        }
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
                    fieldName == "updateFavoriteRuntime" ||
                    fieldName == "getFavoriteRuntime" ||
                    fieldName == "resetFavoriteRuntime"
                ) {
                    continue;
                }
                // These resolvers are handled by dedicated Lambda
                if (props.operationToExclude.includes(fieldName)) {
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
            props.favoriteRuntimeTable,
        );
        dynamoDataSource.createResolver("UpdateFavoriteRuntimeResolver", {
            typeName: "Mutation",
            fieldName: "updateFavoriteRuntime",
            code: appsync.Code.fromAsset(
                path.join(__dirname, "functions/resolvers/favorite-runtime-resolvers/update.js"),
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
        });
        dynamoDataSource.createResolver("ResetFavoriteRuntimeResolver", {
            typeName: "Mutation",
            fieldName: "resetFavoriteRuntime",
            code: appsync.Code.fromAsset(
                path.join(__dirname, "functions/resolvers/favorite-runtime-resolvers/delete.js"),
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
        });
        dynamoDataSource.createResolver("GetFavoriteRuntimeResolver", {
            typeName: "Query",
            fieldName: "getFavoriteRuntime",
            code: appsync.Code.fromAsset(
                path.join(__dirname, "functions/resolvers/favorite-runtime-resolvers/get.js"),
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
        });

        this.appSyncLambdaResolver = lambdaResolver;

        [lambdaResolver, functionDataSource].forEach((element) => {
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
