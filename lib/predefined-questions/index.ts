// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as crypto from "crypto";

import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";
import { generatePrefix } from "../shared/utils";
import { SystemConfig } from "../shared/types";
import { DynamoDBSeeder, Seeds } from "@cloudcomponents/cdk-dynamodb-seeder";
import { NagSuppressions } from "cdk-nag";

/**
 * Properties for initializing an PredefinedQuestions construct
 * @property {SystemConfig} config - CDK System configuration that contains settings for the inference configuration
 */

interface PredefinedQuestionsProps {
    readonly config: SystemConfig;
}

export class PredefinedQuestions extends Construct {
    public readonly table: dynamodb.Table;

    constructor(scope: Construct, id: string, props: PredefinedQuestionsProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.table = new dynamodb.Table(this, "PredefinedQuestions", {
            tableName: `${prefix}-predefinedQuestions`,
            partitionKey: {
                name: "UserId",
                type: dynamodb.AttributeType.STRING,
            },
            sortKey: {
                name: "QuestionId",
                type: dynamodb.AttributeType.STRING,
            },
            billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
            encryption: dynamodb.TableEncryption.AWS_MANAGED,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            pointInTimeRecoverySpecification: {
                pointInTimeRecoveryEnabled: true,
            },
        });

        let seeds = [];
        for (const [questionId, question] of Object.entries(props.config.predefinedQuestions)) {
            seeds.push({
                UserId: "shared",
                QuestionId: questionId,
                Question: question,
            });
        }

        seeds.forEach((seed, index) => {
            const seedHash = crypto
                .createHash("md5")
                .update(JSON.stringify(seed))
                .digest("hex")
                .substring(0, 8); // Take first 8 characters of hash

            new DynamoDBSeeder(this, `seederPredefinedQuestions-${seedHash}`, {
                table: this.table,
                seeds: Seeds.fromInline([seed]),
            });
        });

        const stack = cdk.Stack.of(this);
        NagSuppressions.addResourceSuppressionsByPath(
            stack,
            [
                `/${stack}/Custom::DynamodbSeederCustomDynamodbSeeder/ServiceRole/Resource`,
                `/${stack}/Custom::DynamodbSeederCustomDynamodbSeeder/Resource`,
            ],
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
                {
                    id: "AwsSolutions-L1",
                    reason: "Lambda implicitly created by DynamoDBSeeder.",
                },
            ]
        );
    }
}
