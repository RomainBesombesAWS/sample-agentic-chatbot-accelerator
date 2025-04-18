// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";

import { KbConfig } from "./types";
import { createKnowledgeBase as createKnowledgeBaseMut } from "../../../graphql/mutations";
import { KnowledgeBaseProps } from "../../../API";

import { ConfigurationCommonManager } from "./common";

export function KbConfigurationManager(props: {
    configDialog: KbConfig;
    setConfigDialog: React.Dispatch<React.SetStateAction<KbConfig>>;
}) {
    const handleSave = async (config: KbConfig) => {
        const client = generateClient();
        const response = await client.graphql({
            query: createKnowledgeBaseMut,
            variables: {
                props: JSON.parse(config.value) as KnowledgeBaseProps,
            },
        });
        return response.data.createKnowledgeBase;
    };

    return (
        <ConfigurationCommonManager
            configDialog={props.configDialog}
            setConfigDialog={props.setConfigDialog}
            configType="Knowledge Base"
            onSave={handleSave}
        />
    );
}
