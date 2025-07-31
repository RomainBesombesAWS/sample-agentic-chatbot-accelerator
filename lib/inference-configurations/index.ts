// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as crypto from "crypto";

import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { DynamoDBSeeder, Seeds } from "@cloudcomponents/cdk-dynamodb-seeder";
import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { Agent } from "../agent";
import { Guardrail } from "../guardrail";
import { VectorKnowledgeBase } from "../knowledge-base";
import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";

/**
 * Properties for initializing an InferenceConfiguration construct
 * @property {SystemConfig} config - CDK System configuration that contains settings for the inference configuration
 * @property {bedrock.VectorKnowledgeBase[]} knowledgeBases - Array of vector knowledge bases to be used for inference
 * @property {bedrock.Agent[]} agents - Array of Bedrock agents to be used for inference
 */

interface InferenceConfigurationProps {
    readonly config: SystemConfig;
    readonly knowledgeBases: { [key: string]: VectorKnowledgeBase };
    readonly agents: { [key: string]: Agent };
    readonly guardrails: { [key: string]: Guardrail };
}

/**
 * A construct that creates and configures a DynamoDB table for storing inference configurations.
 *
 * The table uses ConfigName as the partition key and UserId as the sort key.
 * It includes a global secondary index "byUserId" to enable querying by user ID.
 *
 * The table is configured with:
 * - Pay per request billing
 * - AWS managed encryption
 * - Point-in-time recovery enabled
 * - Destroy removal policy
 */
export class InferenceConfiguration extends Construct {
    public readonly table: dynamodb.Table;

    constructor(scope: Construct, id: string, props: InferenceConfigurationProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        this.table = new dynamodb.Table(this, "inferenceConfigurationTable", {
            tableName: `${prefix}-inferenceConfigurationTable`,
            partitionKey: {
                name: "ConfigName",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });
        this.table.addGlobalSecondaryIndex({
            indexName: "byUserId",
            partitionKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
        });

        let seeds = [];
        for (const [kb_key, kb] of Object.entries(props.knowledgeBases)) {
            console.log(kb);
            const updatedConfig = {
                ...props.config.inferenceConfig,
                knowledgeBaseId: kb.knowledgeBase.knowledgeBaseId,
            };

            seeds.push({
                UserId: "shared",
                ConfigName: `kb:${kb_key}`,
                IsCustom: false,
                ExecutionMode: "BEDROCK_KB",
                Value: JSON.stringify(updatedConfig),
            });

            for (const [guardrail_key, guardrail] of Object.entries(props.guardrails)) {
                const configWithGuardrail = {
                    ...updatedConfig,
                    generationConfiguration: {
                        ...updatedConfig.generationConfiguration,
                        guardrailConfiguration: {
                            ...updatedConfig.generationConfiguration.guardrailConfiguration,
                            guardrailId: guardrail.guardrail.guardrailId,
                            guardrailVersion: guardrail.guardrail.guardrailVersion,
                        },
                    },
                };
                seeds.push({
                    UserId: "shared",
                    ConfigName: `kb:${kb_key}-guardrail:${guardrail_key}`,
                    IsCustom: false,
                    ExecutionMode: "BEDROCK_KB",
                    Value: JSON.stringify(configWithGuardrail),
                });
            }
        }

        for (const [agent_key, agent] of Object.entries(props.agents)) {
            const updatedConfig = {
                agentId: agent.agent.agentId,
                agentAliasId: agent.agent.testAlias.aliasId,
                knowledgeBaseConfigurations: agent.agent.knowledgeBases.map((kb) => {
                    return {
                        knowledgeBaseId: kb.knowledgeBaseId,
                        retrievalConfiguration: props.config.inferenceConfig.retrievalConfiguration,
                    };
                }),
                // streaming not working on cross region // TODO - recheck
                ...(agent.agent.foundationModel instanceof bedrock.CrossRegionInferenceProfile
                    ? {}
                    : {
                          streamingConfigurations: {
                              applyGuardrailInterval: 100,
                              streamFinalResponse: true,
                          },
                      }),
            };

            seeds.push({
                UserId: "shared",
                ConfigName: `agent:${agent_key}`,
                IsCustom: false,
                ExecutionMode: "BEDROCK_AGENT",
                Value: JSON.stringify(updatedConfig),
            });
        }

        seeds.forEach((seed, index) => {
            const seedHash = crypto
                .createHash("md5")
                .update(JSON.stringify(seed))
                .digest("hex")
                .substring(0, 8); // Take first 8 characters of hash

            new DynamoDBSeeder(this, `seederConfigurations-${seedHash}`, {
                table: this.table,
                seeds: Seeds.fromInline([seed]),
            });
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
            ],
        );
    }
}
