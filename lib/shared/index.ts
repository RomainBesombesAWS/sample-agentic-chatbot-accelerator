/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of `Shared` construct

Credits for this file go to the author of https://github.com/aws-samples/aws-genai-llm-chatbot
*/
import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";
import * as path from "path";
import { Layer } from "../layer";
import { SharedAssetBundler } from "./shared-asset-bundler";

const pythonRuntime = lambda.Runtime.PYTHON_3_13;
const powerToolsLayerVersion = "5";

/**
 * Shared utilities for Lambda functions
 */
export class Shared extends Construct {
    readonly defaultEnvironmentVariables: Record<string, string>;
    readonly pythonRuntime: lambda.Runtime = pythonRuntime;
    readonly lambdaArchitecture: lambda.Architecture;
    readonly boto3Layer: lambda.ILayerVersion;
    readonly strandsLayer: lambda.ILayerVersion;
    readonly powerToolsLayer: lambda.ILayerVersion;
    readonly sharedCode: SharedAssetBundler;

    constructor(scope: Construct, id: string, lambdaArchitectureId: lambda.Architecture) {
        super(scope, id);

        this.lambdaArchitecture = lambdaArchitectureId;

        this.defaultEnvironmentVariables = {
            POWERTOOLS_DEV: "false",
            LOG_LEVEL: "INFO",
            POWERTOOLS_LOGGER_LOG_EVENT: "true",
            POWERTOOLS_SERVICE_NAME: "logos",
        };

        const powerToolsArn =
            this.lambdaArchitecture === lambda.Architecture.X86_64
                ? `arn:${cdk.Aws.PARTITION}:lambda:${
                      cdk.Aws.REGION
                  }:017000801446:layer:AWSLambdaPowertoolsPythonV3-${pythonRuntime.name.replace(
                      ".",
                      "",
                  )}-x86_64:${powerToolsLayerVersion}`
                : `arn:${cdk.Aws.PARTITION}:lambda:${
                      cdk.Aws.REGION
                  }:017000801446:layer:AWSLambdaPowertoolsPythonV3-${pythonRuntime.name.replace(
                      ".",
                      "",
                  )}-arm64:${powerToolsLayerVersion}`;

        const powerToolsLayer = lambda.LayerVersion.fromLayerVersionArn(
            this,
            "PowertoolsLayer",
            powerToolsArn,
        );

        const boto3Layer = new Layer(this, "Boto3Latest", {
            runtime: pythonRuntime,
            architecture: this.lambdaArchitecture,
            path: path.join(__dirname, "./layers/boto3-latest"),
        });

        const strandsLayer = new Layer(this, "StrandsLatest", {
            runtime: pythonRuntime,
            architecture: this.lambdaArchitecture,
            path: path.join(__dirname, "./layers/strands-agent"),
        });

        this.sharedCode = new SharedAssetBundler(this, "genai-core", [
            path.join(__dirname, "layers", "python-sdk", "genai_core"),
        ]);
        this.powerToolsLayer = powerToolsLayer;
        this.boto3Layer = boto3Layer.layer;
        this.strandsLayer = strandsLayer.layer;
    } // End of construct
}
