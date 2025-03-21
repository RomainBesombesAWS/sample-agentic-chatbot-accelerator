// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as fs from "node:fs";
import * as path from "node:path";

import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { Construct } from "constructs";
import { NagSuppressions } from "cdk-nag";

import { generatePrefix, createLambda } from "../shared/utils";
import { SystemConfig } from "../shared/types";
import { Shared } from "../shared";
import { ActionGroupName } from "../shared/types";

/**
 * Properties for initializing an ActionGroups  construct
 * @interface ActionGroupsProps
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 * @property {Shared} shared - Shared resources and configurations
 */

interface ActionGroupsProps {
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly createActionGroupFilter: Set<String>;
}

export class ActionGroups extends Construct {
    public readonly actionGroups: { [key: string]: bedrock.AgentActionGroup };
    // ... define other action groups

    constructor(scope: Construct, id: string, props: ActionGroupsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);
        this.actionGroups = {} as Record<ActionGroupName, bedrock.AgentActionGroup>;

        if (props.createActionGroupFilter.has(ActionGroupName.DATETIME)) {
            console.log("Creating DateTime Action Group");
            const agDateTime = this.createDateTimeActionGroup(this, props.shared, prefix);
            this.actionGroups[ActionGroupName.DATETIME] = agDateTime;
        }
    }

    /**
     * Creates a DateTime action group for the Bedrock agent
     * @param scope The construct scope
     * @param shared Shared resources
     * @param prefix Prefix for naming resources
     * @returns A Bedrock agent action group
     */

    private createDateTimeActionGroup(
        scope: Construct,
        shared: Shared,
        prefix: string
    ): bedrock.AgentActionGroup {
        // TODO - separate the action Group From the Agent
        const lambdaTimeout = 3;
        const funcTime = createLambda(scope, {
            name: `${prefix}-actiongroup-datetime`,
            asset: "ag-datetime",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: shared,
            envs: {
                DEFAULT_TIME_ZONE: "UTC",
            },
            dir: __dirname,
        });

        const agDateTime = new bedrock.AgentActionGroup({
            name: `${prefix}-actiongroup-datetime`,
            description: "Use this functions to get information about the date-time.",
            executor: bedrock.ActionGroupExecutor.fromlambdaFunction(funcTime),
            enabled: true,
            functionSchema: JSON.parse(
                fs.readFileSync(path.join(__dirname, "schemas/ag-datetime.json"), "utf8")
            ),
        });

        NagSuppressions.addResourceSuppressions(
            funcTime,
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

        return agDateTime;
    }
}
