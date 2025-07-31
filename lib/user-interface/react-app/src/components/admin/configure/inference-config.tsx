// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";

import { Select } from "@cloudscape-design/components";
import { createConfiguration as createConfigurationMut } from "../../../graphql/mutations";
import { InferenceConfig } from "./types";

import { ConfigurationCommonManager } from "./common";
import { ExecutionMode } from "./types";

export function InferenceConfigurationManager(props: {
    configDialog: InferenceConfig;
    setConfigDialog: React.Dispatch<React.SetStateAction<InferenceConfig>>;
}) {
    const getExecutionModeLabel = (mode: ExecutionMode | undefined) => {
        switch (mode) {
            case ExecutionMode.BEDROCK_KB:
                return "Knowledge Base";
            case ExecutionMode.BEDROCK_AGENT:
                return "Bedrock Agent";
            case ExecutionMode.STRANDS_AGENT:
                return "Strands Agent";
            default:
                return "Invalid";
        }
    };
    const additionalControls = (
        <Select
            selectedOption={{
                label: getExecutionModeLabel(props.configDialog.executionMode),
                value: props.configDialog.executionMode || ExecutionMode.BEDROCK_KB,
            }}
            onChange={({ detail }) =>
                props.setConfigDialog((prev) => ({
                    ...prev,
                    executionMode: detail.selectedOption.value as ExecutionMode,
                }))
            }
            options={[
                { label: "Knowledge Base", value: ExecutionMode.BEDROCK_KB },
                { label: "Bedrock Agent", value: ExecutionMode.BEDROCK_AGENT },
                { label: "Strands Agent", value: ExecutionMode.STRANDS_AGENT },
            ]}
        />
    );

    const handleSave = async (config: InferenceConfig) => {
        const client = generateClient();
        const response = await client.graphql({
            query: createConfigurationMut,
            variables: {
                configName: config.id,
                configValue: config.value,
                executionMode: config.executionMode.valueOf(),
            },
        });

        return response.data.createConfiguration;
    };

    return (
        <ConfigurationCommonManager
            configDialog={props.configDialog}
            setConfigDialog={props.setConfigDialog}
            configType="Inference Profile"
            onSave={handleSave}
            additionalControls={additionalControls}
        />
    );
}
