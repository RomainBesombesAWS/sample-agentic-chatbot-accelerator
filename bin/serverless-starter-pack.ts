#!/usr/bin/env node

// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement

import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { ServerlessStarterPackStack } from "../lib/serverless-starter-pack-stack";
import { AwsSolutionsChecks } from "cdk-nag";
import { getConfig } from "./config";

const app = new cdk.App();
const config = getConfig();

new ServerlessStarterPackStack(app, "ServerlessStarterPackStack", {
    config: config,
});
cdk.Aspects.of(app).add(new AwsSolutionsChecks());
