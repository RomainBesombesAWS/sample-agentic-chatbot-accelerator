#!/usr/bin/env node

// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement

import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { LogosStack } from "../lib/logos-stack";
import { AwsSolutionsChecks } from "cdk-nag";
import { getConfig } from "./config";

const app = new cdk.App();
const config = getConfig();

const stackName = "LogosStack";
const stack = new LogosStack(app, stackName, {
    config: config,
});
cdk.Tags.of(stack).add("Stack", "Logos");
cdk.Tags.of(stack).add("Team", "GenAIIC");
if (config.prefix) {
    cdk.Tags.of(stack).add("Environment", config.prefix);
}
cdk.Aspects.of(app).add(new AwsSolutionsChecks());
