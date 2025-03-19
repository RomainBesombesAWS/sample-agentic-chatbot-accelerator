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
}

export class ActionGroups extends Construct {
    public readonly agDateTime: bedrock.AgentActionGroup;
    public readonly actionGroups: { [key: string]: bedrock.AgentActionGroup };
    // ... define other action groups

    constructor(scope: Construct, id: string, props: ActionGroupsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        // TODO - separate the action Group From the Agent
        const lambdaTimeout = 3;
        const funcTime = createLambda(this, {
            name: `${prefix}-actiongroup-datetime`,
            asset: "ag-datetime",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: props.shared,
            envs: {
                DEFAULT_TIME_ZONE: "UTC",
            },
            dir: __dirname,
        });

        this.agDateTime = new bedrock.AgentActionGroup({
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

        this.actionGroups = {
            [ActionGroupName.DATETIME]: this.agDateTime,
        };
    }
}
