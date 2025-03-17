import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Shared } from "./shared";
import { NagSuppressions } from "cdk-nag";
import { GenAIInterface } from "./genai-interface";
import { Direction, SystemConfig } from "./shared/types";
import { Authentication } from "./authentication";
import { ChatbotApi } from "./api";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import { UserInterface } from "./user-interface";
import { generatePrefix } from "./shared/utils";
import { DataProcessing } from "./data-processing";
import { VectorKnowledgeBase } from "./knowledge-base";
import { ActionGroups } from "./action-groups";
import { Agent } from "./agent";
import { InferenceConfiguration } from "./inference-configurations";

export interface LogosProps extends cdk.StackProps {
    readonly config: SystemConfig;
}

export class LogosStack extends cdk.Stack {
    constructor(scope: Construct, id: string, props: LogosProps) {
        super(scope, id, {
            ...props,
            description: "Logos (uksb-enc2nrtqd0)",
        });

        // Parameters
        const architectureParam = new cdk.CfnParameter(this, "LambdaArchitecture", {
            type: "String",
            default: "x86_64",
            allowedValues: ["x86_64", "arm64"],
            description: "The Lambda function architecture (x86_64 or arm64)",
        });

        const lambdaArchitecture =
            architectureParam.valueAsString === "arm64"
                ? lambda.Architecture.ARM_64
                : lambda.Architecture.X86_64;
        process.env.DOCKER_DEFAULT_PLATFORM = lambdaArchitecture.dockerPlatform;

        const prefix = generatePrefix(this, props.config.prefix);

        const shared = new Shared(this, "Shared", lambdaArchitecture);

        const pipeline = new DataProcessing(this, "DataProcessingPipeline", {
            shared: shared,
            config: props.config,
        });

        const inferenceConfigTable = new InferenceConfiguration(this, "InferenceConfigsTable", {
            config: props.config,
        }).table;

        const knowledgeBase = new VectorKnowledgeBase(this, "KnowledgeBaseConstruct", {
            config: props.config,
            configTable: inferenceConfigTable,
            dataSourceBucket: pipeline.dataBucket,
            dataSourcePrefix: props.config.dataProcessing.dataSourcePrefix,
            shared: shared,
        });

        const actionGroups = new ActionGroups(this, "ActionGroupsConstruct", {
            shared: shared,
            config: props.config,
        });

        const agent = new Agent(this, "AgentConstruct", {
            shared: shared,
            config: props.config,
            configTable: inferenceConfigTable,
            knowledgeBases: [knowledgeBase.knowledgeBase],
            actionGroups: [actionGroups.agDateTime],
        });

        const auth = new Authentication(this, "Authentication", props.config);

        const api = new ChatbotApi(this, "ChatbotApi", {
            shared,
            config: props.config,
            userPool: auth.userPool,
            dataBucket: pipeline.dataBucket,
            configTable: inferenceConfigTable,
        });

        const genaiInterface = new GenAIInterface(this, "GenAIInterface", {
            shared: shared,
            config: props.config,
            sessionsTable: api.sessionsTable,
            byUserIdIndex: api.byUserIndex,
            messagesTopic: api.messagesTopic,
            knowledgeBase: knowledgeBase.knowledgeBase,
            agent: agent.agent,
            api: api.graphqlApi,
        });
        api.messagesTopic.addSubscription(
            new subscriptions.SqsSubscription(genaiInterface.ingestionQueue, {
                filterPolicyWithMessageBody: {
                    direction: sns.FilterOrPolicy.filter(
                        sns.SubscriptionFilter.stringFilter({
                            allowlist: [Direction.In],
                        })
                    ),
                },
            })
        );

        new UserInterface(this, "UserInterface", {
            config: props.config,
            userPoolId: auth.userPool.userPoolId,
            userPoolClientId: auth.userPoolClient.userPoolClientId,
            identityPool: auth.identityPool,
            api: api,
        });

        // Suppressing CDK-NAG errors:
        NagSuppressions.addResourceSuppressionsByPath(
            this,
            [
                `/${this.stackName}/LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a/ServiceRole/Resource`,
                `/${this.stackName}/LogRetentionaae0aa3c5b4d4f87b02d85b201efdd8a/ServiceRole/DefaultPolicy/Resource`,
                `/${this.stackName}/BucketNotificationsHandler050a0587b7544547bf325f094a3db834/Role/Resource`,
                `/${this.stackName}/BucketNotificationsHandler050a0587b7544547bf325f094a3db834/Role/DefaultPolicy/Resource`,
                // `/${this.stackName}/BucketNotificationsHandler050a0587b7544547bf325f094a3db834/ServiceRole/DefaultPolicy/Resource`,
                `/${this.stackName}/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C/ServiceRole/Resource`,
                `/${this.stackName}/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C/ServiceRole/DefaultPolicy/Resource`,
            ],
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
                {
                    id: "AwsSolutions-IAM5",
                    reason: "IAM role implicitly created by CDK.",
                },
            ]
        );
        NagSuppressions.addResourceSuppressionsByPath(
            this,
            [
                `/${this.stackName}/Custom::CDKBucketDeployment8693BB64968944B69AAFB0CC9EB8756C/Resource`,
            ],
            [
                {
                    id: "AwsSolutions-L1",
                    reason: "Resource automatically created by CDK.",
                },
            ]
        );
    }
}
