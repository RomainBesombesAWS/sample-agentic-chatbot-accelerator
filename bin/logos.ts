#!/usr/bin/env node

// Copyright 2026 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement

import * as cdk from "aws-cdk-lib";
import { AwsSolutionsChecks } from "cdk-nag";
import "source-map-support/register";
import { LogosStack } from "../lib/logos-stack";
import { getConfig } from "./config";

const app = new cdk.App();
const config = getConfig();

// in principle if the prefix is `dev` the stack should be called dev-Logos
// however, we, treat `dev` as default config. This might be changed if you are starting from scratch in a new account
const baseName = "Logos";
const stackName = config.prefix == "" ? baseName : `${config.prefix}-${baseName}`;
const stack = new LogosStack(app, stackName, {
    config: config,
});
cdk.Tags.of(stack).add("Stack", baseName.toLowerCase());
cdk.Tags.of(stack).add("Team", "genaiic");
if (config.prefix) {
    cdk.Tags.of(stack).add("Environment", config.prefix.toLowerCase());
}
cdk.Aspects.of(app).add(new AwsSolutionsChecks());
