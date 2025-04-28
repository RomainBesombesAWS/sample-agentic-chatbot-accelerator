// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { MetadataConfig } from "./types";

import { generateClient } from "aws-amplify/api";
import { updateMetadata as updateMetadataMut } from "../../../graphql/mutations";
import { ConfigurationCommonManager } from "./common";

export function MetadataUpdateManager(props: {
    configDialog: MetadataConfig;
    setConfigDialog: React.Dispatch<React.SetStateAction<MetadataConfig>>;
}) {
    const handleSave = async (config: MetadataConfig) => {
        const client = generateClient();
        const response = await client.graphql({
            query: updateMetadataMut,
            variables: {
                documentId: config.id,
                metadata: config.value,
            },
        });

        return response.data.updateMetadata;
    };

    return (
        <ConfigurationCommonManager
            configDialog={props.configDialog}
            setConfigDialog={props.setConfigDialog}
            configType="Metadata"
            onSave={handleSave}
            nameRequired={false}
        />
    );
}
