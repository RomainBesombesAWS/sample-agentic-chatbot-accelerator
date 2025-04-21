// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as path from "node:path";

import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { Construct } from "constructs";
import { NagSuppressions } from "cdk-nag";

import { generatePrefix } from "../shared/utils";
import { SystemConfig } from "../shared/types";
import { Shared } from "../shared";
import { ActionGroupName } from "../shared/types";
import { DateTimeActionGroup } from "./constructs/ag-datetime";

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

        console.log("Creating DateTime Action Group");
        const agDateTime = new DateTimeActionGroup(this, "DateTimeActionGroup", {
            shared: props.shared,
            prefix: prefix,

        });

        this.actionGroups[ActionGroupName.DATETIME] = agDateTime.ag;

    }
}
