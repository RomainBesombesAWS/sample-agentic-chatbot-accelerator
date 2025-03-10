/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import * as cdk from "aws-cdk-lib";
import * as cognitoIdentityPool from "@aws-cdk/aws-cognito-identitypool-alpha";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import { NagSuppressions } from "cdk-nag";
import { Construct } from "constructs";

import { execSync, ExecSyncOptionsWithBufferEncoding } from "node:child_process";
import * as path from "node:path";

import { ChatbotApi } from "../api";
import { SystemConfig } from "../shared/types";
import { Utils } from "../shared/utils";
import { PublicWebsite } from "./public-website";
import { generatePrefix } from "../shared/utils";

/**
 * Properties of the UserInterface construct
 */
export interface UserInterfaceProps {
    readonly config: SystemConfig;
    readonly userPoolId: string;
    readonly userPoolClientId: string;
    readonly identityPool: cognitoIdentityPool.IdentityPool;
    readonly api: ChatbotApi;
}

/**
 * AWS resources to publish React app
 *
 * TODO: support private website hosting (current version deploy a public facing URL)
 */
export class UserInterface extends Construct {
    public readonly publishedDomain: string;

    /**
     * Creates a new `UserInterface`
     * @param scope ...
     * @param id ...
     * @param props ...
     */
    constructor(scope: Construct, id: string, props: UserInterfaceProps) {
        super(scope, id);

        const pathToApp = path.join(__dirname, "react-app");
        const pathToBuild = path.join(pathToApp, "dist");

        const prefix = generatePrefix(this, props.config.prefix);
        const account = cdk.Stack.of(this).account;

        const logsBucket = new s3.Bucket(this, "WebsiteLogsBucket", {
            bucketName: `${prefix}-website-log-bucket-${account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
            enforceSSL: true,
        });

        const websiteBucket = new s3.Bucket(this, "WebsiteBucket", {
            bucketName: `${prefix}-website-bucket-${account}`,
            blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
            removalPolicy: cdk.RemovalPolicy.DESTROY,
            autoDeleteObjects: true,
            enforceSSL: true,
            serverAccessLogsBucket: logsBucket,
        });

        const publicWebsite = new PublicWebsite(this, "PublicWebsite", {
            ...props,
            websiteBucket: websiteBucket,
        });
        const distribution = publicWebsite.distribution;
        this.publishedDomain = publicWebsite.distribution.distributionDomainName;
        const redirectSignIn = `https://${this.publishedDomain}`;

        const exportsAsset = s3deploy.Source.jsonData("aws-exports.json", {
            aws_project_region: cdk.Aws.REGION,
            aws_cognito_region: cdk.Aws.REGION,
            aws_user_pools_id: props.userPoolId,
            aws_user_pools_web_client_id: props.userPoolClientId,
            aws_cognito_identity_pool_id: props.identityPool.identityPoolId,
            Auth: {
                region: cdk.Aws.REGION,
                userPoolId: props.userPoolId,
                userPoolWebClientId: props.userPoolClientId,
            },
            // TODO - uncomment when APO added
            aws_appsync_graphqlEndpoint: props.api.graphqlApi.graphqlUrl,
            aws_appsync_region: cdk.Aws.REGION,
            aws_appsync_authenticationType: "AMAZON_COGNITO_USER_POOLS",
            aws_polly_region: cdk.Aws.REGION,
            aws_polly_default_engine: props.config.pollyDefaultParameters.engine,
            aws_polly_default_languageCode: props.config.pollyDefaultParameters.languageCode,
            aws_polly_default_voiceId: props.config.pollyDefaultParameters.voiceId,
            aws_transcribe_region: cdk.Aws.REGION,
            aws_transcribe_default_languageCode:
                props.config.transcribeDefaultParameters.languageCode,
            // Todo - uncomment if source files in S3 bucket
            // Storage: {
            //   AWSS3: {
            //     bucket: props.chatbotFilesBucket.bucketName,
            //     region: cdk.Aws.REGION,
            //   },
            // },
            // Todo - uncomment if you want to keep track of deployment configuration.
            config: {},
        });

        // Todo - add permissions if you want to allow users to upload files for chat
        // props.identityPool

        const asset = s3deploy.Source.asset(pathToApp, {
            bundling: {
                image: cdk.DockerImage.fromRegistry("public.ecr.aws/sam/build-nodejs18.x:latest"),
                command: [
                    "sh",
                    "-c",
                    [
                        "npm --cache /tmp/.npm install",
                        `npm --cache /tmp/.npm run build`,
                        "cp -aur /asset-input/dist/* /asset-output/",
                    ].join(" && "),
                ],
                local: {
                    tryBundle(outputDir: string) {
                        try {
                            const options: ExecSyncOptionsWithBufferEncoding = {
                                stdio: "inherit",
                                env: {
                                    ...process.env,
                                },
                            };

                            // Safe because the command is not user provided
                            execSync(`npm --silent --prefix "${pathToApp}" ci`, options); //NOSONAR Needed for the build process.
                            execSync(`npm --silent --prefix "${pathToApp}" run build`, options); //NOSONAR
                            Utils.copyDirRecursive(pathToBuild, outputDir);
                        } catch (e) {
                            console.error(e);
                            return false;
                        }

                        return true;
                    },
                },
            },
        });

        new s3deploy.BucketDeployment(this, "UserInterfaceDeployment", {
            prune: false,
            sources: [asset, exportsAsset],
            destinationBucket: websiteBucket,
            distribution: distribution,
        });

        /**
         * CDK NAG suppression
         */
        NagSuppressions.addResourceSuppressions(logsBucket, [
            {
                id: "AwsSolutions-S1",
                reason: "Bucket is the server access logs bucket for websiteBucket.",
            },
        ]);
    }
}
