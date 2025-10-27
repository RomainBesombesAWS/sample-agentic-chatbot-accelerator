// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as crypto from "crypto";

import {
    bedrock,
    opensearchserverless as oss,
    opensearch_vectorindex as osvi,
} from "@cdklabs/generative-ai-cdk-constructs";
import { DynamoDBSeeder, Seeds } from "@cloudcomponents/cdk-dynamodb-seeder";
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as eventsources from "aws-cdk-lib/aws-lambda-event-sources";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sqs from "aws-cdk-lib/aws-sqs";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { Shared } from "../shared";
import { ChunkingStrategyType, KnowledgeBaseParameters, SystemConfig } from "../shared/types";
import { createLambda, createQueue, generatePrefix } from "../shared/utils";

import { DefaultMap } from "../shared/utils";

const VALID_EMBEDDING_MODELS = [
    "amazon.titan-embed-text-v2:0",
    "cohere.embed-english-v3",
    "cohere.embed-multilingual-v3",
];

const VALID_DIMENSIONS = [256, 512, 1024];

/**
 * Properties for initializing a VectorKnowledgeBase construct
 * @interface VectorKnowledgeBaseProps
 * @property {string} name - Name of the knowledge base
 * @property {KnowledgeBaseParameters} knowledgeBaseParameters - Parameters for configuring the knowledge base including embedding model and chunking strategy
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 * @property {s3.Bucket} dataSourceBucket - S3 bucket containing the source data to be ingested
 * @property {string[]} dataSourcePrefixes - Prefix path within the S3 bucket where source data is located
 * @property {Shared} shared - Shared resources and configurations used across the stack
 */
interface VectorKnowledgeBaseProps {
    readonly name: string;
    readonly knowledgeBaseParameters: KnowledgeBaseParameters;
    readonly config: SystemConfig;
    readonly dataSourceBucket: s3.Bucket;
    readonly dataSourcePrefixes: { [key: string]: string };
    readonly shared: Shared;
    readonly dataSourcePrefixToInputPrefixes: DefaultMap<string, string[]>;
}

export class VectorKnowledgeBase extends Construct {
    public readonly knowledgeBase: bedrock.VectorKnowledgeBase;
    public readonly s3DataSourceRules: events.Rule[] = [];

    // KB syncs are handled universally for all instances of the VectorKnowledgeBase
    // leveraging singleton/static resources at the class level
    public static _kbInventoryTable: dynamodb.Table;
    private static _queueSyncPipeline: sqs.Queue;
    private static _funcStartSync: lambda.Function;
    private static _vectorCollection: oss.VectorCollection;
    private static _kbRole: iam.Role;
    private static _dataSourceBucket: s3.Bucket;

    constructor(scope: Construct, id: string, props: VectorKnowledgeBaseProps) {
        super(scope, id);

        const prefix = generatePrefix(scope);

        // static components
        const ossVectorCollection = VectorKnowledgeBase.getOrCreateOssVectorStore(scope, prefix);
        const kbInventoryTable = VectorKnowledgeBase.getOrCreateTable(scope, prefix);
        const [queueSyncPipeline, funcStartSync] = VectorKnowledgeBase.getOrCreateSyncQueue(
            scope,
            props.shared,
            prefix,
            kbInventoryTable,
        );
        const dataSourceBucket = VectorKnowledgeBase.getOrCreateDataSourceBucket(
            props.dataSourceBucket,
        );
        const kbRole = VectorKnowledgeBase.getOrCreateKbRole(
            scope,
            prefix,
            dataSourceBucket,
            ossVectorCollection,
        );

        const embeddingModelConfig = props.knowledgeBaseParameters.embeddingModel;

        if (!VALID_EMBEDDING_MODELS.includes(embeddingModelConfig.modelId)) {
            throw new Error(
                `${
                    props.knowledgeBaseParameters.embeddingModel.modelId
                } is not supported. Valid options are ${VALID_EMBEDDING_MODELS.join(", ")}`,
            );
        }
        if (!VALID_DIMENSIONS.includes(embeddingModelConfig.vectorDimension)) {
            throw new Error(
                `${
                    embeddingModelConfig.vectorDimension
                } is not supported. Valid options are ${VALID_DIMENSIONS.join(", ")}`,
            );
        }

        if (
            embeddingModelConfig.modelId.startsWith("cohere.") &&
            embeddingModelConfig.vectorDimension !== 1024
        ) {
            throw new Error("Cohere embedding models only support 1024 dimensions");
        }

        const embeddingModel = new bedrock.BedrockFoundationModel(embeddingModelConfig.modelId, {
            supportsKnowledgeBase: true,
            vectorDimensions: embeddingModelConfig.vectorDimension,
        });

        const vectoField = "vector-field";
        const vectorIndex = new osvi.VectorIndex(this, `${props.name}-vectorIndex`, {
            collection: ossVectorCollection,
            indexName: props.name,
            vectorField: vectoField,
            vectorDimensions: embeddingModelConfig.vectorDimension,
            mappings: [],
        });

        this.knowledgeBase = new bedrock.VectorKnowledgeBase(this, `${props.name}-knowledgeBase`, {
            embeddingsModel: embeddingModel,
            name: `${prefix}-${props.name}-knowledgeBase`,
            vectorStore: ossVectorCollection,
            vectorIndex: vectorIndex,
            vectorField: vectoField,
            indexName: props.name,
            description:
                props.knowledgeBaseParameters.description ||
                "Knowledge Base for searching helpful information.",
            existingRole: kbRole,
        });

        // TODO - evaluate whether it is relevant to add advanced parsing Strategy as deployment option
        // const parsingStrategy = bedrock.ParsingStrategy.foundationModel({
        //     parsingModel: bedrock.BedrockFoundationModel.ANTHROPIC_CLAUDE_HAIKU_V1_0,
        // });

        let chunkingStrategy = undefined;
        let chunkingStrategyProps = undefined;

        if (
            props.knowledgeBaseParameters.chunkingStrategy.type === ChunkingStrategyType.FIXED_SIZE
        ) {
            chunkingStrategyProps =
                props.knowledgeBaseParameters.chunkingStrategy.fixedChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for fixed chunking");
            }

            chunkingStrategy = bedrock.ChunkingStrategy.fixedSize({
                maxTokens: chunkingStrategyProps.maxTokens,
                overlapPercentage: chunkingStrategyProps.overlapPercentage,
            });
        } else if (
            props.knowledgeBaseParameters.chunkingStrategy.type ===
            ChunkingStrategyType.HIERARCHICAL
        ) {
            chunkingStrategyProps =
                props.knowledgeBaseParameters.chunkingStrategy.hierarchicalChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for hierarchical chunking");
            }
            chunkingStrategy = bedrock.ChunkingStrategy.hierarchical({
                overlapTokens: chunkingStrategyProps.overlapTokens,
                maxParentTokenSize: chunkingStrategyProps.maxParentTokenSize,
                maxChildTokenSize: chunkingStrategyProps.maxChildTokenSize,
            });
        } else if (
            props.knowledgeBaseParameters.chunkingStrategy.type === ChunkingStrategyType.SEMANTIC
        ) {
            chunkingStrategyProps =
                props.knowledgeBaseParameters.chunkingStrategy.semanticChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for semantic chunking");
            }

            chunkingStrategy = bedrock.ChunkingStrategy.semantic({
                bufferSize: chunkingStrategyProps.bufferSize,
                breakpointPercentileThreshold: chunkingStrategyProps.breakpointPercentileThreshold,
                maxTokens: chunkingStrategyProps.maxTokens,
            });
        } else if (
            props.knowledgeBaseParameters.chunkingStrategy.type === ChunkingStrategyType.NONE
        ) {
            chunkingStrategy = bedrock.ChunkingStrategy.NONE;
        } else {
            throw new Error(
                `Add implementation for chunking strategy type ${props.knowledgeBaseParameters.chunkingStrategy.type}`,
            );
        }

        let seeds: Record<string, unknown>[] = [];
        Object.entries(props.dataSourcePrefixes).forEach(([key, inclusionPrefix]) => {
            // KB Create data source
            const dataSource = new bedrock.S3DataSource(this, `${props.name}-${key}-dataSource`, {
                dataSourceName: `${prefix}-${props.name}-${key}-dataSource`,
                bucket: dataSourceBucket,
                knowledgeBase: this.knowledgeBase,
                description: "Default S3 Data Source that the Logos stack creates at deployment.",
                inclusionPrefixes: [inclusionPrefix],
                chunkingStrategy: chunkingStrategy,
            });

            // Create EventBridge rule
            const s3InputEventRule = new events.Rule(this, `${props.name}-${key}-s3DataSource`, {
                ruleName: `${prefix}-${props.name}-${key}-s3DataSource`,
                eventPattern: {
                    source: ["aws.s3"],
                    detailType: ["Object Created", "Object Deleted"],
                    detail: {
                        bucket: { name: [dataSourceBucket.bucketName] },
                        object: { key: [{ prefix: `${inclusionPrefix}/` }] },
                    },
                },
            });

            // Add the rule to our collection for cleanup purposes
            this.s3DataSourceRules.push(s3InputEventRule);

            s3InputEventRule.addTarget(
                new targets.SqsQueue(queueSyncPipeline, {
                    message: events.RuleTargetInput.fromObject({
                        bucket: events.EventField.fromPath("$.detail.bucket.name"),
                        key: events.EventField.fromPath("$.detail.object.key"),
                        s3RequestTimestamp: events.EventField.fromPath("$.time"),
                        knowledgeBaseId: this.knowledgeBase.knowledgeBaseId,
                        dataSourceId: dataSource.dataSourceId,
                    }),
                }),
            );

            const inputPrefixes = props.dataSourcePrefixToInputPrefixes.get(inclusionPrefix) ?? [];
            inputPrefixes.forEach((elem: string) => {
                seeds.push({
                    KnowledgeBaseId: this.knowledgeBase.knowledgeBaseId,
                    DataSourceId: dataSource.dataSourceId,
                    RawInputPrefix: elem,
                    DataSourcePrefix: inclusionPrefix,
                    S3DataProcessingRuleName: s3InputEventRule.ruleName,
                });
            });
        });

        seeds.forEach((seed, index) => {
            const seedHash = crypto
                .createHash("md5")
                .update(JSON.stringify(seed))
                .digest("hex")
                .substring(0, 8); // Take first 8 characters of hash

            new DynamoDBSeeder(this, `seederKbInventory-${seedHash}`, {
                table: kbInventoryTable,
                seeds: Seeds.fromInline([seed]),
            });
        });

        // Grant Bedrock permissions
        funcStartSync.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "bedrock:StartIngestionJob",
                    "bedrock:GetIngestionJob",
                    "bedrock:ListIngestionJobs",
                ],
                resources: [this.knowledgeBase.knowledgeBaseArn],
            }),
        );
    }

    private static getOrCreateOssVectorStore(
        scope: Construct,
        prefix: string,
    ): oss.VectorCollection {
        if (!this._vectorCollection) {
            this._vectorCollection = new oss.VectorCollection(scope, "OssVectorCollection", {
                collectionName: `${prefix.toLowerCase().replace(/[^a-z0-9-]/g, "")}-knowledgebase`,
                description: `Knowledge Bases Common Collection`,
                collectionType: oss.VectorCollectionType.VECTORSEARCH,
            });
        }
        return this._vectorCollection;
    }

    public static getOssVectorStore(): oss.VectorCollection {
        if (!this._vectorCollection) {
            throw new Error("Vector collection has not been initialized");
        }
        return this._vectorCollection;
    }

    private static getOrCreateDataSourceBucket(dataSourceBucket: s3.Bucket): s3.Bucket {
        if (!this._dataSourceBucket) {
            this._dataSourceBucket = dataSourceBucket;
        }
        if (this._dataSourceBucket.bucketName != dataSourceBucket.bucketName) {
            throw new Error("This construct assumes you always use the same dataSourceBucket");
        }
        return this._dataSourceBucket;
    }

    public static getKbRole(): iam.Role {
        if (!this._kbRole) {
            throw new Error("Role has not been initialized");
        }
        return this._kbRole;
    }

    private static getOrCreateKbRole(
        scope: Construct,
        prefix: string,
        bucket: s3.Bucket,
        ossVectorCollection: oss.VectorCollection,
    ): iam.Role {
        if (!this._kbRole) {
            console.log("Creating KB ROle", `${prefix}-kbRole`);
            this._kbRole = new iam.Role(scope, "KnowledgeBaseRole", {
                roleName: `${prefix}-kbRole`,
                assumedBy: new iam.ServicePrincipal("bedrock.amazonaws.com").withConditions({
                    StringEquals: {
                        "aws:SourceAccount": cdk.Aws.ACCOUNT_ID,
                    },
                    ArnLike: {
                        "aws:SourceArn": `arn:aws:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:knowledge-base/*`,
                    },
                }),
            });
        }

        // Add the policy statements to the role
        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["bedrock:CreateKnowledgeBase"],
                resources: ["*"],
            }),
        );

        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: [
                    "bedrock:DeleteKnowledgeBase",
                    "bedrock:TagResource",
                    "bedrock:UpdateKnowledgeBase",
                ],
                resources: [
                    `arn:${cdk.Aws.PARTITION}:bedrock:${cdk.Aws.REGION}:${cdk.Aws.ACCOUNT_ID}:knowledge-base/*`,
                ],
            }),
        );

        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["iam:PassRole"],
                resources: [`arn:aws:iam::${cdk.Aws.ACCOUNT_ID}:role/${prefix}-kbRole`],
            }),
        );

        // Add the new statements
        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["bedrock:InvokeModel"],
                resources: [`arn:aws:bedrock:${cdk.Aws.REGION}::foundation-model/*`],
            }),
        );

        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["s3:GetBucket*", "s3:GetObject*", "s3:List*"],
                resources: [
                    `arn:aws:s3:::${bucket.bucketName}`,
                    `arn:aws:s3:::${bucket.bucketName}/*`,
                ],
            }),
        );

        this._kbRole.addToPolicy(
            new iam.PolicyStatement({
                effect: iam.Effect.ALLOW,
                actions: ["aoss:APIAccessAll"],
                resources: [ossVectorCollection.collectionArn],
            }),
        );

        return this._kbRole;
    }

    private static getOrCreateTable(scope: Construct, prefix: string): dynamodb.Table {
        if (!this._kbInventoryTable) {
            console.log("Creating table", `${prefix}-knowledgeBaseInventory`);
            this._kbInventoryTable = new dynamodb.Table(scope, "KnowledgeBaseInventory", {
                tableName: `${prefix}-knowledgeBaseInventory`,
                partitionKey: { name: "KnowledgeBaseId", type: dynamodb.AttributeType.STRING },
                sortKey: { name: "DataSourceId", type: dynamodb.AttributeType.STRING },
                billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
                removalPolicy: cdk.RemovalPolicy.DESTROY,
                pointInTimeRecoverySpecification: {
                    pointInTimeRecoveryEnabled: true,
                },
            });
        }
        return this._kbInventoryTable;
    }

    private static getOrCreateSyncQueue(
        scope: Construct,
        shared: Shared,
        prefix: string,
        kbInventoryTable: dynamodb.Table,
    ): [sqs.Queue, lambda.Function] {
        if (!this._queueSyncPipeline) {
            this._funcStartSync = createLambda(scope, {
                name: `${prefix}-syncKnowledgeBase`,
                asset: "sync-knowledgebase",
                handler: "index.handler",
                timeout: 1,
                memorySize: 128,
                shared: shared,
                dir: __dirname,
                envs: {
                    KNOWLEDGEBASE_TABLE_NAME: kbInventoryTable.tableName,
                },
            });
            kbInventoryTable.grantReadWriteData(this._funcStartSync);
            this._queueSyncPipeline = createQueue(scope, {
                name: `${prefix}-syncKnowledgeBase`,
                maxReceiveCount: 3,
                visibilityTimeout: 3,
            });

            this._funcStartSync.addEventSource(
                new eventsources.SqsEventSource(this._queueSyncPipeline, {
                    batchSize: 10,
                    maxBatchingWindow: cdk.Duration.seconds(10),
                    reportBatchItemFailures: true,
                }),
            );

            NagSuppressions.addResourceSuppressions(
                this._funcStartSync,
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
        return [this._queueSyncPipeline, this._funcStartSync];
    }
}
