// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";

import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";

const VALID_ORCHESTRATING_MODELS = [
    // Anthropic models
    "anthropic.claude-3-haiku-20240307-v1:0",
    "anthropic.claude-3-sonnet-20240229-v1:0",
    "anthropic.claude-3-5-haiku-20241022-v1:0",
    "anthropic.claude-3-5-sonnet-20240620-v1:0",
    "anthropic.claude-3-5-sonnet-20241022-v2:0",
    "anthropic.claude-3-7-sonnet-20250219-v1:0",
    // Nova models
    "amazon.nova-micro-v1:0",
    "amazon.nova-lite-v1:0",
    "amazon.nova-pro-v1:0",
    "amazon.nova-premier-v1:0",
];

/**
 * Properties for initializing an Agent construct
 * @interface AgentBaseProps
 * @property {string} name - The name of the agent
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 * @property {bedrock.VectorKnowledgeBase[]} knowledgeBases - Bedrock Knowledge Base attached to the agent
 * @property {bedrock.AgentActionGroup[]} actionGroups - Action Groups attached to the agent
 * @property {string} orchestratingModelId - The ID of the foundation model used to orchestrate the agent
 * @property {string} instruction - Agent instruction
 */

interface AgentBaseProps {
    readonly name: string;
    readonly config: SystemConfig;
    readonly knowledgeBases: bedrock.VectorKnowledgeBase[];
    readonly actionGroups: bedrock.AgentActionGroup[];
    readonly orchestratingModelId: string;
    readonly crossRegion?: "us" | "eu" | "apac";
    readonly instruction?: string;
}

const crossRegionMap = {
    us: bedrock.CrossRegionInferenceProfileRegion.US,
    eu: bedrock.CrossRegionInferenceProfileRegion.EU,
    apac: bedrock.CrossRegionInferenceProfileRegion.APAC,
};
export class Agent extends Construct {
    public readonly agent: bedrock.Agent;

    constructor(scope: Construct, id: string, props: AgentBaseProps) {
        super(scope, id);

        const prefix = generatePrefix(this);

        if (!VALID_ORCHESTRATING_MODELS.includes(props.orchestratingModelId)) {
            throw new Error(
                `${props.orchestratingModelId} is not supported. ` +
                    `Valid options are ${VALID_ORCHESTRATING_MODELS.join(", ")}`,
            );
        }

        const orchestratingModel = new bedrock.BedrockFoundationModel(props.orchestratingModelId, {
            supportsKnowledgeBase: false,
            supportsCrossRegion: true,
        });

        const foundationModel = props.crossRegion
            ? bedrock.CrossRegionInferenceProfile.fromConfig({
                  model: orchestratingModel,
                  geoRegion: crossRegionMap[props.crossRegion],
              })
            : orchestratingModel;

        // create agent
        this.agent = new bedrock.Agent(this, `${props.name}-agent`, {
            name: `${prefix}-${props.name}-agent`,
            foundationModel: foundationModel,
            instruction:
                props.instruction ||
                "You are a helpful assistant that answers questions " +
                    "based on the provided knowledge base and Action Group functions.",
            userInputEnabled: true,
            shouldPrepareAgent: true,
        });

        // Override the foundation model permissions with streaming support
        this.agent.role.addToPrincipalPolicy(
            new iam.PolicyStatement({
                actions: ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
                resources: [
                    `arn:${cdk.Aws.PARTITION}:bedrock:*::foundation-model/*`, // All regions, all models
                ],
            }),
        );

        // Add cross-region inference profile permissions
        this.agent.role.addToPrincipalPolicy(
            new iam.PolicyStatement({
                actions: [
                    "bedrock:GetInferenceProfile",
                    "bedrock:InvokeModel",
                    "bedrock:InvokeModelWithResponseStream",
                ],
                resources: [
                    `arn:${cdk.Aws.PARTITION}:bedrock:*:${cdk.Aws.ACCOUNT_ID}:inference-profile/*`, // All regions
                ],
            }),
        );

        const knowledgeBases = props.knowledgeBases;
        knowledgeBases.forEach((kb) => {
            this.agent.addKnowledgeBase(kb);
        });

        props.actionGroups.forEach((ag) => {
            this.agent.addActionGroup(ag);
        });

        this.agent.role.addToPrincipalPolicy(
            new iam.PolicyStatement({
                actions: ["lambda:InvokeFunction"],
                resources: props.actionGroups
                    .map((ag) => ag.executor?.lambdaFunction?.functionArn)
                    .filter((arn): arn is string => arn !== undefined),
            }),
        );

        // Add the NagSuppression for the specific IAM policy
        NagSuppressions.addResourceSuppressions(
            this.agent.role,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason:
                        "The Bedrock agent requires permissions to invoke the Lambda function " +
                        "for the action group. The resource pattern is generated by the CDK " +
                        "construct and cannot be more specific.",
                },
            ],
            true,
        );
    }
}
