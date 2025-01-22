/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import * as path from "path";

import * as appsync from "aws-cdk-lib/aws-appsync";
import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sns from "aws-cdk-lib/aws-sns";
import { Construct } from "constructs";
import { UserPool } from "aws-cdk-lib/aws-cognito";
import { NagSuppressions } from "cdk-nag";

import { SystemConfig } from "../shared/types";
import { Shared } from "../shared";
import { generatePrefix } from "../shared/utils";

interface WebsocketResolversProps {
    readonly topic: sns.ITopic;
    readonly userPool: UserPool;
    readonly shared: Shared;
    readonly config: SystemConfig;
    readonly api: appsync.GraphqlApi;
}

/**
 * WebsocketResolvers - Manages AppSync resolvers for websocket communication
 *
 * This class sets up the following resolvers:
 *  - sendQuery: Lambda resolver for sending queries via SNS
 *  - publishResponse: Resolver for publishing responses
 *  - receiveMessages: Subscription resolver for receiving messages
 */
export class WebsocketResolvers extends Construct {
    public readonly sendQueryResolver: appsync.Resolver;

    constructor(scope: Construct, id: string, props: WebsocketResolversProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.sendQueryResolver = this.create_send_query_resolver(prefix, props);

        const noneDataSource = props.api.addNoneDataSource("none", {
            name: "relay-source",
        });
        props.api.createResolver("publish-response-resolver", {
            typeName: "Mutation",
            fieldName: "publishResponse",
            code: appsync.Code.fromAsset(
                path.join(
                    __dirname,
                    "functions/resolvers/publish-response-resolver.js"
                )
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
            dataSource: noneDataSource,
        });
        props.api.createResolver("subscription-resolver", {
            typeName: "Subscription",
            fieldName: "receiveMessages",
            code: appsync.Code.fromAsset(
                path.join(
                    __dirname,
                    "functions/resolvers/subscribe-resolver.js"
                )
            ),
            runtime: appsync.FunctionRuntime.JS_1_0_0,
            dataSource: noneDataSource,
        });
    }

    private create_send_query_resolver(
        prefix: string,
        props: WebsocketResolversProps
    ): appsync.Resolver {
        const api = props.api;
        const snsTopic = props.topic;
        const resolverFunction = new lambda.Function(
            this,
            "sendQueryLambdaResolver",
            {
                functionName: `${prefix}-sendQueryLambdaResolver`,
                code: lambda.Code.fromAsset(
                    path.join(
                        __dirname,
                        "functions/resolvers/send-query-lambda-resolver"
                    )
                ),
                handler: "index.handler",
                environment: {
                    SNS_TOPIC_ARN: snsTopic.topicArn,
                },
                layers: [props.shared.powerToolsLayer],
                runtime: lambda.Runtime.PYTHON_3_13,
                timeout: cdk.Duration.minutes(1),
            }
        );
        snsTopic.grantPublish(resolverFunction);
        const functionDataSource = api.addLambdaDataSource(
            "realtimeResolverFunction",
            resolverFunction
        );
        const resolver = api.createResolver("send-message-resolver", {
            typeName: "Mutation",
            fieldName: "sendQuery",
            dataSource: functionDataSource,
        });
        NagSuppressions.addResourceSuppressions(
            functionDataSource,
            [
                {
                    id: "AwsSolutions-IAM5",
                    reason: "IAM role implicitly created by CDK.",
                },
            ],
            true
        );
        NagSuppressions.addResourceSuppressions(
            resolverFunction,
            [
                {
                    id: "AwsSolutions-IAM4",
                    reason: "IAM role implicitly created by CDK.",
                },
            ],
            true
        );

        return resolver;
    }
}
