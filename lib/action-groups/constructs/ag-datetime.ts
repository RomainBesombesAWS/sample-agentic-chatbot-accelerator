// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as fs from "node:fs";
import * as path from "node:path";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { Construct } from "constructs";
import { NagSuppressions } from "cdk-nag";
import { createLambda } from "../../shared/utils";
import { Shared } from "../../shared";

/**
 * Creates a Bedrock Agent Action Group for handling date-time operations
 * @param shared Shared resources and configurations
 * @param prefix Prefix for naming resources
 * @param vpc VPC where Lambda function will be deployed
 * @param sg Security group for Lambda function
 * @returns A configured Bedrock AgentActionGroup for date-time operations
 */

interface DateTimeActionGroupProps {
    shared: Shared;
    prefix: string;
    vpc?: ec2.Vpc;
    sg?: ec2.SecurityGroup;
}

export class DateTimeActionGroup extends Construct {
    public readonly ag: bedrock.AgentActionGroup;

    constructor(scope: Construct, id: string, props: DateTimeActionGroupProps) {
        super(scope, id);

        if ((props.vpc && !props.sg) || (!props.vpc && props.sg))
            throw new Error("Both vpc and sg must be provided if one is provided");

        const lambdaTimeout = 3;
        const funcTime = createLambda(scope, {
            name: `${props.prefix}-actiongroup-datetime`,
            asset: "ag-datetime",
            handler: "index.handler",
            timeout: lambdaTimeout,
            memorySize: 512,
            shared: props.shared,
            envs: {
                DEFAULT_TIME_ZONE: "UTC",
            },
            dir: `${__dirname}/../`,
            ...(props.vpc &&
                props.sg && {
                    vpc: props.vpc,
                    securityGroups: [props.sg],
                }),
        });

        this.ag = new bedrock.AgentActionGroup({
            name: `${props.prefix}-actiongroup-datetime`,
            description: "Date-Time tool.",
            executor: bedrock.ActionGroupExecutor.fromlambdaFunction(funcTime),
            enabled: true,
            functionSchema: JSON.parse(
                fs.readFileSync(path.join(`${__dirname}/../`, "schemas/ag-datetime.json"), "utf8")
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
    }
}
