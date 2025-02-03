/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/

/**
 * Enum representing the direction of message flow in relation to an SNS topic.
 * IN - Messages flowing into the SNS topic
 * OUT - Messages flowing out from the SNS topic
 */
export enum Direction {
    In = "IN",
    Out = "OUT",
}

/**
 * Configuration interface for the CDK deployment
 * @property prefix - Prefix string used for CDK deployment resources
 * @property enableGeoRestrictions - Flag to enable/disable geographic restrictions in Cloudfront
 * @property allowedGeoRegions - List of allowed geographic regions when restrictions are enabled
 */
export interface SystemConfig {
    prefix: string;

    enableGeoRestrictions: boolean;

    allowedGeoRegions: string[];

    dataProcessing: {
        inputPrefix: string;
        dataSourcePrefix: string;
        extractedTextPrefix: string;
        languageCode: string;
    }
}
