/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/

import * as fs from "node:fs";
import * as path from "node:path";

import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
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
 * @returns The generated prefix string, either "{prefix}-{stackname}" if prefix provided, or just "{stackname}"
 */
export function generatePrefix(construct: Construct, prefix: string): string {
    const stackName = cdk.Stack.of(construct).stackName.toLowerCase();
    return prefix ? `${prefix}-${stackName}` : stackName;
}
