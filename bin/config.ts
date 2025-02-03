/* Copyright 2024 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import { SystemConfig } from "../lib/shared/types";
import { existsSync, readFileSync } from "fs";

export function getConfig(): SystemConfig {
    if (existsSync("./bin/config.json")) {
        return JSON.parse(
            readFileSync("./bin/config.json").toString("utf8")
        ) as SystemConfig;
    }
    return {
        prefix: "dev",
        enableGeoRestrictions: false,
        allowedGeoRegions: [],
        dataProcessing: {
            inputPrefix: "inputs",
            dataSourcePrefix: "knowledge-base-data-source", extractedTextPrefix: "processing/text",
            languageCode: "en-US",
        }
    };
}

export const config: SystemConfig = getConfig();
