// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as eventsources from "aws-cdk-lib/aws-lambda-event-sources";
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { Construct } from "constructs";
import { SystemConfig, ChunkingStrategyType } from "../shared/types";
import { DynamoDBSeeder, Seeds } from "@cloudcomponents/cdk-dynamodb-seeder";
import { NagSuppressions } from "cdk-nag";
import { generatePrefix, createLambda, createQueue } from "../shared/utils";
import { Shared } from "../shared";

const VALID_EMBEDDING_MODELS = [
    "amazon.titan-embed-text-v2:0",
    "cohere.embed-english-v3",
    "cohere.embed-multilingual-v3",
];

const VALID_DIMENSIONS = [256, 512, 1024];

/**
 * Properties for initializing a VectorKnowledgeBase construct
 * @interface VectorKnowledgeBaseProps
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 * @property {s3.Bucket} dataSourceBucket - S3 bucket containing the source data to be ingested
 * @property {string} dataSourcePrefix - Prefix path within the S3 bucket where source data is located
 * @property {dynamodb.Table} configTable - DynamoDB table containing the inference configuration
 */
interface VectorKnowledgeBaseProps {
    config: SystemConfig;
    dataSourceBucket: s3.Bucket;
    dataSourcePrefix: string;
    configTable: dynamodb.Table;
    shared: Shared;
}

export class VectorKnowledgeBase extends Construct {
    public readonly knowledgeBase: bedrock.VectorKnowledgeBase;

    // KB syncs are handled universally for all instances of the VectorKnowledgeBase
    // leveraging singleton/static resources at the class level
    private static _kbInventoryTable: dynamodb.Table;
    private static _queueSyncPipeline: sqs.Queue;
    private static _funcStartSync: lambda.Function;

    constructor(scope: Construct, id: string, props: VectorKnowledgeBaseProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        // static components
        const kbInventoryTable = VectorKnowledgeBase.getOrCreateTable(this, prefix);
        const [queueSyncPipeline, funcStartSync] = VectorKnowledgeBase.getOrCreateSyncQueue(
            this,
            props.shared,
            prefix,
            kbInventoryTable
        );

        const embeddingModelConfig = props.config.embeddingModel;

        if (!VALID_EMBEDDING_MODELS.includes(embeddingModelConfig.modelId)) {
            throw new Error(
                `${
                    props.config.embeddingModel.modelId
                } is not supported. Valid options are ${VALID_EMBEDDING_MODELS.join(", ")}`
            );
        }
        if (!VALID_DIMENSIONS.includes(embeddingModelConfig.vectorDimension)) {
            throw new Error(
                `${
                    embeddingModelConfig.vectorDimension
                } is not supported. Valid options are ${VALID_DIMENSIONS.join(", ")}`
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

        this.knowledgeBase = new bedrock.VectorKnowledgeBase(this, "DefaultKnowledgeBase", {
            embeddingsModel: embeddingModel,
            name: `${prefix}-defaultKnowledgeBase`,
            description:
                "Default Vector Knowledge Base that the Logos stack creates at deployment.",
        });

        // TODO - evaluate whether it is relevant to add advanced parsing Strategy as deployment option
        // const parsingStrategy = bedrock.ParsingStrategy.foundationModel({
        //     parsingModel: bedrock.BedrockFoundationModel.ANTHROPIC_CLAUDE_HAIKU_V1_0,
        // });

        let chunkingStrategy = undefined;
        let chunkingStrategyProps = undefined;

        if (props.config.chunkingStrategy.type === ChunkingStrategyType.FIXED_SIZE) {
            chunkingStrategyProps = props.config.chunkingStrategy.fixedChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for fixed chunking");
            }

            chunkingStrategy = bedrock.ChunkingStrategy.fixedSize({
                maxTokens: chunkingStrategyProps.maxTokens,
                overlapPercentage: chunkingStrategyProps.overlapPercentage,
            });
        } else if (props.config.chunkingStrategy.type === ChunkingStrategyType.HIERARCHICAL) {
            chunkingStrategyProps = props.config.chunkingStrategy.hierarchicalChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for hierarchical chunking");
            }
            chunkingStrategy = bedrock.ChunkingStrategy.hierarchical({
                overlapTokens: chunkingStrategyProps.overlapTokens,
                maxParentTokenSize: chunkingStrategyProps.maxParentTokenSize,
                maxChildTokenSize: chunkingStrategyProps.maxChildTokenSize,
            });
        } else if (props.config.chunkingStrategy.type === ChunkingStrategyType.SEMANTIC) {
            chunkingStrategyProps = props.config.chunkingStrategy.semanticChunkingProps;
            if (chunkingStrategyProps === undefined) {
                throw new Error("Missing mandatory properties for semantic chunking");
            }

            chunkingStrategy = bedrock.ChunkingStrategy.semantic({
                bufferSize: chunkingStrategyProps.bufferSize,
                breakpointPercentileThreshold: chunkingStrategyProps.breakpointPercentileThreshold,
                maxTokens: chunkingStrategyProps.maxTokens,
            });
        } else if (props.config.chunkingStrategy.type === ChunkingStrategyType.NONE) {
            chunkingStrategy = bedrock.ChunkingStrategy.NONE;
        } else {
            throw new Error(
                `Add implementation for chunking strategy type ${props.config.chunkingStrategy.type}`
            );
        }

        // KB Create data source
        const dataSource = new bedrock.S3DataSource(this, "DefaultDataSource", {
            bucket: props.dataSourceBucket,
            knowledgeBase: this.knowledgeBase,
            dataSourceName: `${prefix}-defaultDataSource`,
            description: "Default S3 Data Source that the Logos stack creates at deployment.",
            inclusionPrefixes: [props.dataSourcePrefix],
            chunkingStrategy: chunkingStrategy,
        });

        // Create EventBridge rule
        const s3InputEventRule = new events.Rule(this, "s3DataSource", {
            ruleName: `${prefix}-s3DataSource`,
            eventPattern: {
                source: ["aws.s3"],
                detailType: ["Object Created", "Object Deleted"],
                detail: {
                    bucket: { name: [props.dataSourceBucket.bucketName] },
                    object: { key: [{ prefix: `${props.dataSourcePrefix}/` }] },
                },
            },
        });

        s3InputEventRule.addTarget(
            new targets.SqsQueue(queueSyncPipeline, {
                message: events.RuleTargetInput.fromObject({
                    bucket: events.EventField.fromPath("$.detail.bucket.name"),
                    key: events.EventField.fromPath("$.detail.object.key"),
                    s3RequestTimestamp: events.EventField.fromPath("$.time"),
                    knowledgeBaseId: this.knowledgeBase.knowledgeBaseId,
                    dataSourceId: dataSource.dataSourceId,
                }),
            })
        );

        // Grant Bedrock permissions
        funcStartSync.addToRolePolicy(
            new iam.PolicyStatement({
                actions: [
                    "bedrock:StartIngestionJob",
                    "bedrock:GetIngestionJob",
                    "bedrock:ListIngestionJobs",
                ],
                resources: [this.knowledgeBase.knowledgeBaseArn],
            })
        );

        const updatedConfig = {
            ...props.config.inferenceConfig,
            knowledgeBaseId: this.knowledgeBase.knowledgeBaseId,
        };
        let seeds = [
            {
                UserId: "shared",
                ConfigName: "default",
                IsCustom: false,
                AgentMode: false,
                Value: JSON.stringify(updatedConfig),
            },
        ];

        if (props.config.guardrailParameters !== undefined) {
            const guardrail = new bedrock.Guardrail(this, "defaultRagGuardrail", {
                name: `${prefix}-defaultRagGuardrail`,
                description:
                    "Perform basic guardrails for RAG by enabling grounding check and relevance check.",
            });
            guardrail.addContextualGroundingFilter({
                type: bedrock.ContextualGroundingFilterType.GROUNDING,
                threshold: props.config.guardrailParameters.groundingThreshold,
            });
            guardrail.addContextualGroundingFilter({
                type: bedrock.ContextualGroundingFilterType.RELEVANCE,
                threshold: props.config.guardrailParameters.relevanceThreshold,
            });

            guardrail.createVersion(props.config.guardrailParameters.version);

            const configWithGuardrail = {
                ...updatedConfig,
                generationConfiguration: {
                    ...updatedConfig.generationConfiguration,
                    guardrailConfiguration: {
                        ...updatedConfig.generationConfiguration.guardrailConfiguration,
                        guardrailId: guardrail.guardrailId,
                        guardrailVersion: guardrail.guardrailVersion,
                    },
                },
            };
            seeds.push({
                UserId: "shared",
                ConfigName: "defaultWithGuardrail",
                IsCustom: false,
                AgentMode: false,
                Value: JSON.stringify(configWithGuardrail),
            });
        }

        new DynamoDBSeeder(this, "KBModeSeeder", {
            table: props.configTable,
            seeds: Seeds.fromInline(seeds),
        });

        const stack = cdk.Stack.of(this);
        NagSuppressions.addResourceSuppressionsByPath(
            stack,
            [
                `/${stack}/Custom::DynamodbSeederCustomDynamodbSeeder/ServiceRole/Resource`,
                `/${stack}/Custom::DynamodbSeederCustomDynamodbSeeder/Resource`,
            ],
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
                {
                    id: "AwsSolutions-L1",
                    reason: "Lambda implicitly created by DynamoDBSeeder.",
                },
            ]
        );
    }

    private static getOrCreateTable(scope: Construct, prefix: string): dynamodb.Table {
        if (!this._kbInventoryTable) {
            this._kbInventoryTable = new dynamodb.Table(scope, "KnowledgeBaseInventoryTable", {
                tableName: `${prefix}-knowledgeBaseInventoryTable`,
                partitionKey: { name: "KnowledgeBaseId", type: dynamodb.AttributeType.STRING },
                sortKey: { name: "DataSourceId", type: dynamodb.AttributeType.STRING },
                billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
                removalPolicy: cdk.RemovalPolicy.DESTROY,
            });
        }
        return this._kbInventoryTable;
    }

    private static getOrCreateSyncQueue(
        scope: Construct,
        shared: Shared,
        prefix: string,
        kbInventoryTable: dynamodb.Table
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
                    maxBatchingWindow: cdk.Duration.seconds(20),
                    reportBatchItemFailures: true,
                })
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
                true
            );
        }
        return [this._queueSyncPipeline, this._funcStartSync];
    }
}
