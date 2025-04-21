/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/

import * as fs from "node:fs";
import * as path from "node:path";

import * as cdk from "aws-cdk-lib";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as logs from "aws-cdk-lib/aws-logs";

import { Construct } from "constructs";
import { Shared } from ".";
/**
 * Utility class providing static helper methods for file system operations.
 * This class is abstract and cannot be instantiated.
 */
export abstract class Utils {
    /**
     * Recursively copies a directory and all its contents to a target location.
     * Creates the target directory if it doesn't exist.
     *
     * @param sourceDir - The path to the source directory to copy from
     * @param targetDir - The path to the target directory to copy to
     * @throws {Error} If source directory doesn't exist or if filesystem operations fail
     */
    static copyDirRecursive(sourceDir: string, targetDir: string): void {
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir);
        }

        const files = fs.readdirSync(sourceDir);

        for (const file of files) {
            const sourceFilePath = path.join(sourceDir, file);
            const targetFilePath = path.join(targetDir, file);
            const stats = fs.statSync(sourceFilePath);

            if (stats.isDirectory()) {
                Utils.copyDirRecursive(sourceFilePath, targetFilePath);
            } else {
                fs.copyFileSync(sourceFilePath, targetFilePath);
            }
        }
    }
}

/**
 * Generates a prefix string by combining an optional prefix with the lowercase stack name.
 *
 * @param construct - The CDK construct to get the stack name from
 * @param prefix - Optional prefix to prepend to the stack name
 * @returns The generated prefix string, either "{prefix}-{stack-name}" if prefix provided, or just "{stack-name}"
 */
export function generatePrefix(construct: Construct, prefix: string): string {
    const stackName = cdk.Stack.of(construct).stackName.toLowerCase();
    return prefix ? `${prefix}-${stackName}` : stackName;
}

/**
 * Properties for configuring a Lambda function
 * @interface LambdaProps
 * @property {string} name - The name of the Lambda function
 * @property {string} asset - The path to the Lambda function code asset
 * @property {string} handler - The handler function name
 * @property {number} timeout - The function timeout in minutes
 * @property {number} memorySize - The function memory size in MB
 * @property {SfnStepsProps} constructProps - Shared construct properties
 * @property {Record<string,string>} envs - Environment variables for the function
 * @property {boolean} [createQueue] - Whether to create a dead-letter SQS queue for the function
 */
interface LambdaProps {
    readonly name: string;
    readonly asset: string;
    readonly handler: string;
    readonly timeout: number;
    readonly memorySize: number;
    readonly shared: Shared;
    readonly envs: Record<string, string>;
    readonly dir: string;
    readonly createQueue?: boolean;
}

export function createLambda(construct: Construct, props: LambdaProps) {
    let dlq = undefined;
    if (props.createQueue === true) {
        dlq = new sqs.Queue(construct, `${props.name}-dlq`, {
            queueName: `${props.name}-dlq`,
            retentionPeriod: cdk.Duration.days(3),
            enforceSSL: true,
            encryption: sqs.QueueEncryption.SQS_MANAGED,
        });
    }

    const lambdaFunc = new lambda.Function(construct, props.name, {
        functionName: props.name,
        handler: props.handler,
        code: props.shared.sharedCode.bundleWithLambdaAsset(
            path.join(props.dir, `./functions/${props.asset}`)
        ),
        runtime: props.shared.pythonRuntime,
        architecture: props.shared.lambdaArchitecture,
        timeout: cdk.Duration.minutes(props.timeout),
        memorySize: props.memorySize,
        logRetention: logs.RetentionDays.ONE_WEEK,
        layers: [props.shared.powerToolsLayer, props.shared.boto3Layer],
        environment: props.envs,
        tracing: lambda.Tracing.ACTIVE,
        deadLetterQueue: dlq,
        deadLetterQueueEnabled: props.createQueue,
    });
    if (dlq) {
        dlq.grantSendMessages(lambdaFunc);
    }

    return lambdaFunc;
}

interface QueueProps {
    readonly name: string;
    readonly visibilityTimeout: number;
    readonly maxReceiveCount: number;
}

export function createQueue(construct: Construct, props: QueueProps) {
    const dlq = new sqs.Queue(construct, `${props.name}-dlq`, {
        queueName: `${props.name}-dlq`,
        enforceSSL: true,
        encryption: sqs.QueueEncryption.SQS_MANAGED,
    });
    return new sqs.Queue(construct, `${props.name}-queue`, {
        queueName: `${props.name}-queue`,
        visibilityTimeout: cdk.Duration.minutes(props.visibilityTimeout),
        enforceSSL: true,
        encryption: sqs.QueueEncryption.SQS_MANAGED,
        deadLetterQueue: {
            queue: dlq,
            maxReceiveCount: props.maxReceiveCount,
        },
        removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
}

/**
 * A Map subclass that automatically creates and sets default values for missing keys.
 * Similar to Python's collections.defaultdict.
 *
 * @typeparam K - The type of keys in the map
 * @typeparam V - The type of values in the map
 */
export class DefaultMap<K, V> extends Map<K, V> {
    /**
     * Creates a new DefaultMap instance
     * @param defaultFactory - A function that returns the default value for missing keys
     */
    constructor(private defaultFactory: () => V) {
        super();
    }

    /**
     * Gets the value for a key, creating and setting a default value if the key doesn't exist
     * @param key - The key to look up
     * @returns The value associated with the key, or a new default value if the key was missing
     */
    get(key: K): V {
        if (!this.has(key)) {
            this.set(key, this.defaultFactory());
        }
        return super.get(key)!;
    }
}
