/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Definition of the class `SharedAssetBundler`

Credits for this file go to the author of https://github.com/aws-samples/aws-genai-llm-chatbot
*/
import {
    AssetHashType,
    BundlingOutput,
    DockerImage,
    aws_s3_assets,
} from "aws-cdk-lib";
import { Code, S3Code } from "aws-cdk-lib/aws-lambda";
import { Asset } from "aws-cdk-lib/aws-s3-assets";
import { md5hash } from "aws-cdk-lib/core/lib/helpers-internal";
import { Construct } from "constructs";
import * as path from "path";
import * as fs from "fs";

// Helper function to sanitize paths
function sanitizePath(inputPath: string): string {
    const sanitizedPath = path.normalize(inputPath);

    // Check if the sanitized path starts with the current working directory
    const cwd = process.cwd();
    if (!sanitizedPath.startsWith(cwd)) {
        throw new Error("Invalid path: Path traversal detected");
    }

    return sanitizedPath;
}

/**
 * Calculates a hash value from an array of file/directory paths.
 *
 * The hash is calculated by recursively traversing directories, hashing
 * the contents of files and directories, and combining the results.
 *
 * @param paths - An array of file/directory paths to hash
 * @returns A hashed string representing the contents
 */
function calculateHash(paths: string[]): string {
    return paths.reduce((mh, p) => {
        const sanitizedPath = sanitizePath(p);
        const dirs = fs.readdirSync(sanitizedPath);
        let hash = calculateHash(
            dirs
                .filter((d) =>
                    fs.statSync(path.join(sanitizedPath, d)).isDirectory()
                )
                .map((v) => path.join(sanitizedPath, v))
        );
        return md5hash(
            mh +
                dirs
                    .filter((d) =>
                        fs.statSync(path.join(sanitizedPath, d)).isFile()
                    )
                    .reduce((h, f) => {
                        return md5hash(
                            h + fs.readFileSync(path.join(sanitizedPath, f))
                        );
                    }, hash)
        );
    }, "");
}

/**
 * Bundles shared asset files with an asset.
 */
export class SharedAssetBundler extends Construct {
    private readonly sharedAssets: string[];
    private readonly WORKING_PATH = "/asset-input/";

    /**
     * Instantiate a new SharedAssetBundler. You then invoke `bundleWithAsset(pathToAsset)` to
     * bundle your asset code with the common code.
     *
     * For Lambda function handler assets, you can use `bundleWithLambdaAsset(pathToAsset)` as
     * a drop-in replacement for `lambda.Code.fromAsset()`
     *
     * @param scope
     * @param id
     * @param commonFolders : array of common folders to bundle with your asset code
     */
    constructor(scope: Construct, id: string, sharedAssets: string[]) {
        super(scope, id);
        this.sharedAssets = sharedAssets;
    }

    /**
     * Bundles the given asset path with shared assets.
     *
     * @param assetPath - Path to the asset file
     * @returns The bundled asset
     */
    bundleWithAsset(assetPath: string): Asset {
        console.log(`Bundling asset ${assetPath}`);
        const asset = new aws_s3_assets.Asset(
            this,
            md5hash(assetPath).slice(0, 6),
            {
                path: assetPath,
                bundling: {
                    image: DockerImage.fromBuild(
                        path.posix.join(__dirname, "./alpine-zip")
                    ),
                    command: [
                        "zip",
                        "-r",
                        path.posix.join("/asset-output", "asset.zip"),
                        ".",
                    ],
                    volumes: this.sharedAssets.map((f) => ({
                        containerPath: path.posix.join(
                            this.WORKING_PATH,
                            path.basename(f)
                        ),
                        hostPath: f,
                    })),
                    workingDirectory: this.WORKING_PATH,
                    outputType: BundlingOutput.ARCHIVED,
                },
                assetHash: calculateHash([assetPath, ...this.sharedAssets]),
                assetHashType: AssetHashType.CUSTOM,
            }
        );
        return asset;
    }

    /**
     * Bundles the given asset path for Lambda and returns code.
     *
     * @param assetPath - Path to the asset file
     * @returns The bundled code
     */
    bundleWithLambdaAsset(assetPath: string): S3Code {
        const asset = this.bundleWithAsset(assetPath);
        return Code.fromBucket(asset.bucket, asset.s3ObjectKey);
    }
}
