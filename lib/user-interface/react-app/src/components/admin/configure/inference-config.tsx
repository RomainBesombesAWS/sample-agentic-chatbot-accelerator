// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";

import { InferenceConfig } from "./types";
import { Toggle } from "@cloudscape-design/components";
import { createConfiguration as createConfigurationMut } from "../../../graphql/mutations";

import { ConfigurationCommonManager } from "./common";

export function InferenceConfigurationManager(props: {
    configDialog: InferenceConfig;
    setConfigDialog: React.Dispatch<React.SetStateAction<InferenceConfig>>;
}) {
    const additionalControls = (
        <Toggle
            onChange={({ detail }) =>
                props.setConfigDialog((prev) => ({
                    ...prev,
                    agentMode: detail.checked,
                }))
            }
            checked={props.configDialog.agentMode ?? false}
        >
            Agentic mode
        </Toggle>
    );

    const handleSave = async (config: InferenceConfig) => {
        const client = generateClient();
        const response = await client.graphql({
            query: createConfigurationMut,
            variables: {
                configName: config.id,
                configValue: config.value,
                isAgenticMode: config.agentMode,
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
