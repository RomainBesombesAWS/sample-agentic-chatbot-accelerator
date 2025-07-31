// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
export interface BaseConfig {
    id: string;
    value: string;
    visible: boolean;
}

export enum ExecutionMode {
    BEDROCK_KB = "BEDROCK_KB",
    BEDROCK_AGENT = "BEDROCK_AGENT",
    STRANDS_AGENT = "STRANDS_AGENT",
}

export interface InferenceConfig extends BaseConfig {
    executionMode: ExecutionMode;
}

export interface KbConfig extends BaseConfig {}

export interface DataSourceConfig extends BaseConfig {
    kbId: string;
}

export interface MetadataConfig extends BaseConfig {
    kbId: string;
}

export type ConfigType = "Inference Profile" | "Knowledge Base" | "Data Source" | "Metadata";

export type OperationStatus = "success" | "in-progress" | "failed";
