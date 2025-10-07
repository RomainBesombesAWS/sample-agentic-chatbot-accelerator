import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";
import { ActionGroups } from "./action-groups";
import { Agent } from "./agent";
import { ChatbotApi } from "./api";
import { Authentication } from "./authentication";
import { Cleanup } from "./cleanup";
import { DataPrivateBucket } from "./data-private";
import { DataProcessing } from "./data-processing";
import { GenAIInterface } from "./genai-interface";
import { Guardrail } from "./guardrail";
import { InferenceConfiguration } from "./inference-configurations";
import { VectorKnowledgeBase } from "./knowledge-base";
import { PredefinedQuestions } from "./predefined-questions";
import { Shared } from "./shared";
import { Direction, Framework, SystemConfig } from "./shared/types";
import { UserInterface } from "./user-interface";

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

        const shared = new Shared(this, "Shared", lambdaArchitecture);

        Object.fromEntries(
            Object.entries(props.config.dataProcessingParameters ?? {}).map(([_name, _config]) => [
                _name,
                new DataProcessing(this, `DataProcessingPipeline-${_name}`, {
                    name: _name,
                    shared: shared,
                    config: props.config,
                    dataProcessing: _config,
                }),
            ]),
        );

        const knowledgeBases: { [key: string]: VectorKnowledgeBase } = Object.fromEntries(
            Object.entries(props.config.knowledgeBaseParameters ?? {}).map(([_name, _config]) => [
                _name,
                new VectorKnowledgeBase(this, `KnowledgeBase-${_name}`, {
                    name: _name,
                    knowledgeBaseParameters: _config,
                    config: props.config,
                    dataSourceBucket: DataProcessing._dataBucket,
                    dataSourcePrefixes: Object.fromEntries(
                        [..._config.dataProcessings].map((x) => [
                            x,
                            props.config.dataProcessingParameters[x].dataSourcePrefix,
                        ]),
                    ),
                    shared: shared,
                    dataSourcePrefixToInputPrefixes:
                        DataProcessing._dataSourcePrefixToInputPrefixes,
                }),
            ]),
        );

        const dataPrivateBucket = new DataPrivateBucket(this, "DataPrivateBucketConstruct", {
            config: props.config,
        });

        const actionGroups = new ActionGroups(this, "ActionGroupsConstruct", {
            shared: shared,
            config: props.config,
            createActionGroupFilter: new Set(
                Object.values(props.config.agentParameters ?? {})
                    .map((agent) => agent.actionGroups ?? [])
                    .flat(),
            ),
            dataPrivateBucket: dataPrivateBucket.dataPrivateBucket,
            dataPrivateBucketAccessRole: dataPrivateBucket.dataPrivateBucketAccessRole,
        });

        const agents: { [key: string]: Agent } = Object.fromEntries(
            Object.entries(props.config.agentParameters ?? {}).map(([_name, _config]) => [
                _name,
                new Agent(this, `Agent-${_name}`, {
                    name: _name,
                    config: props.config,
                    knowledgeBases:
                        _config.knowledgeBases?.map(
                            (kbName) => knowledgeBases[kbName].knowledgeBase,
                        ) || [],
                    actionGroups:
                        _config.actionGroups?.map((agName) => actionGroups.actionGroups[agName]) ||
                        [],
                    orchestratingModelId: _config.orchestratingModelId,
                    crossRegion: _config.crossRegion,
                    instruction: _config.instruction,
                }),
            ]),
        );

        const guardrails: { [key: string]: Guardrail } = Object.fromEntries(
            Object.entries(props.config.guardrailParameters ?? {}).map(([_name, _config]) => [
                _name,
                new Guardrail(this, `Guardrail-${_name}`, {
                    name: _name,
                    shared,
                    config: props.config,
                    guardrailParameters: _config,
                }),
            ]),
        );

        const inferenceConfigTable = new InferenceConfiguration(this, "InferenceConfigsTable", {
            config: props.config,
            knowledgeBases: knowledgeBases,
            agents: agents,
            guardrails: guardrails,
        }).table;

        const predefinedQuestionsTable = new PredefinedQuestions(this, "PredefinedQuestionsTable", {
            config: props.config,
        }).table;

        const auth = new Authentication(this, "Authentication", props.config);

        const api = new ChatbotApi(this, "ChatbotApi", {
            shared,
            config: props.config,
            userPool: auth.userPool,
            dataBucket: DataProcessing._dataBucket,
            configTable: inferenceConfigTable,
            documentTable: DataProcessing._documentTable,
            kbInventoryTable: VectorKnowledgeBase._kbInventoryTable,
            vectorCollection: VectorKnowledgeBase.getOssVectorStore(),
            kbRole: VectorKnowledgeBase.getKbRole(),
            predefinedQuestionsTable: predefinedQuestionsTable,
            dataPrivateBucket: dataPrivateBucket.dataPrivateBucket,
            dataPrivateBucketAccessRole: dataPrivateBucket.dataPrivateBucketAccessRole,
            queueStartPipeline: DataProcessing._queueStartPipeline,
        });

        const genaiInterface = new GenAIInterface(this, "GenAIInterface", {
            shared: shared,
            config: props.config,
            sessionsTable: api.sessionsTable,
            agentTable: api.agentsTable,
            byUserIdIndex: api.byUserIndex,
            messagesTopic: api.messagesTopic,
            knowledgeBases: Object.entries(knowledgeBases ?? {}).map(
                ([_name, kb]) => kb.knowledgeBase,
            ),
            agents: Object.entries(agents ?? {}).map(([_name, agent]) => agent.agent),
            api: api.graphqlApi,
        });
        api.messagesTopic.addSubscription(
            new subscriptions.SqsSubscription(genaiInterface.bedrockIngestionQueue, {
                filterPolicyWithMessageBody: {
                    direction: sns.FilterOrPolicy.filter(
                        sns.SubscriptionFilter.stringFilter({
                            allowlist: [Direction.In],
                        }),
                    ),
                    framework: sns.FilterOrPolicy.filter(
                        sns.SubscriptionFilter.stringFilter({
                            allowlist: [Framework.BEDROCK_MANAGED],
                        }),
                    ),
                },
            }),
        );

        api.messagesTopic.addSubscription(
            new subscriptions.SqsSubscription(genaiInterface.strandsIngestionQueue, {
                filterPolicyWithMessageBody: {
                    direction: sns.FilterOrPolicy.filter(
                        sns.SubscriptionFilter.stringFilter({
                            allowlist: [Direction.In],
                        }),
                    ),
                    framework: sns.FilterOrPolicy.filter(
                        sns.SubscriptionFilter.stringFilter({
                            allowlist: [Framework.STRANDS],
                        }),
                    ),
                },
            }),
        );

        new UserInterface(this, "UserInterface", {
            config: props.config,
            userPoolId: auth.userPool.userPoolId,
            userPoolClientId: auth.userPoolClient.userPoolClientId,
            identityPool: auth.identityPool,
            api: api,
            dataBucket: DataProcessing._dataBucket,
        });

        new Cleanup(this, "Cleanup", {
            shared: shared,
            tables: {
                kbInventoryTable: VectorKnowledgeBase._kbInventoryTable,
            },
            knowledgeBases: knowledgeBases,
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
            ],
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
            ],
        );
    }
}
