// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";
import { NagSuppressions } from "cdk-nag";

import { generatePrefix } from "../shared/utils";
import { SystemConfig } from "../shared/types";

/**
 * Properties for initializing an DataPrivateBucket  construct
 * @interface DataPrivateBucketProps
 * @property {SystemConfig} config - CDK System configuration that contains settings for the knowledge base
 */

interface DataPrivateBucketProps {
    readonly config: SystemConfig;
}

export class DataPrivateBucket extends Construct {
    public readonly dataPrivateBucket: s3.Bucket;
    public readonly dataPrivateBucketAccessRole: iam.Role;

    constructor(scope: Construct, id: string, props: DataPrivateBucketProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        const removalCondition = ["prod-", "prd-", "live-"].some((p) =>
            prefix.toLowerCase().startsWith(p.toLowerCase())
        )
            ? cdk.RemovalPolicy.RETAIN
            : cdk.RemovalPolicy.DESTROY;
        const autoDeleteObjects = removalCondition === cdk.RemovalPolicy.DESTROY;

        const stack = cdk.Stack.of(scope);
        const loggingBucket = new s3.Bucket(scope, "logsDataPrivate", {
            bucketName: `${prefix}-logging-data-private-${stack.region}-${stack.account}`,
            encryption: s3.BucketEncryption.S3_MANAGED,
            enforceSSL: true,
            versioned: true,
            removalPolicy: removalCondition,
            autoDeleteObjects: autoDeleteObjects,
        });

        this.dataPrivateBucket = new s3.Bucket(scope, "dataPrivateBucket", {
            bucketName: `${prefix}-data-private-${stack.region}-${stack.account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            encryption: s3.BucketEncryption.S3_MANAGED,
            removalPolicy: removalCondition,
            enforceSSL: true,
            serverAccessLogsBucket: loggingBucket,
            serverAccessLogsPrefix: `/aws/${prefix}/data-private-bucket/logs`,
            autoDeleteObjects: autoDeleteObjects,
        });

        this.dataPrivateBucketAccessRole = new iam.Role(scope, "dataPrivateBucketAccessRole", {
            assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
            inlinePolicies: {
                s3Access: new iam.PolicyDocument({
                    statements: [
                        new iam.PolicyStatement({
                            effect: iam.Effect.ALLOW,
                            actions: [
                                "s3:Abort*",
                                "s3:DeleteObject*",
                                "s3:GetBucket*",
                                "s3:GetObject*",
                                "s3:List*",
                                "s3:PutObject",
                                "s3:PutObjectLegalHold",
                                "s3:PutObjectRetention",
                                "s3:PutObjectTagging",
                                "s3:PutObjectVersionTagging",
                            ],
                            resources: [
                                `arn:aws:s3:::${this.dataPrivateBucket.bucketName}`,
                                `arn:aws:s3:::${this.dataPrivateBucket.bucketName}/\${aws:PrincipalTag/username}/*`,
                            ],
                        }),
                    ],
                }),
            },
        });

        NagSuppressions.addResourceSuppressions(
            this.dataPrivateBucketAccessRole,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "Acknowledged: wildcard use.",
                },
            ],
            true
        );
    }
}
