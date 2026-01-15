// ----------------------------------------------------------------------
// Copyright 2026 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import {
    Box,
    Button,
    FormField,
    Modal,
    Select,
    SpaceBetween,
    Table,
    Textarea,
} from "@cloudscape-design/components";
import { useContext, useEffect, useState } from "react";
import { AppContext } from "../../../common/app-context";
import { AgentCoreRuntimeConfiguration } from "../../wizard/types";

interface VersionInfo {
    version: string;
    qualifiers: string[];
}

interface ViewVersionModalProps {
    visible: boolean;
    onDismiss: () => void;
    agentName: string;
    versions: VersionInfo[];
    onVersionSelect: (version: string) => Promise<AgentCoreRuntimeConfiguration>;
}

export default function ViewVersionModal({
    visible,
    onDismiss,
    agentName,
    versions,
    onVersionSelect,
}: ViewVersionModalProps) {
    const appContext = useContext(AppContext);

    const [selectedVersion, setSelectedVersion] = useState<string>("");
    const [agentConfig, setAgentConfig] = useState<AgentCoreRuntimeConfiguration | null>(null);
    const [loadingConfig, setLoadingConfig] = useState(false);

    const handleVersionChange = async (version: string) => {
        if (!version) return;

        setSelectedVersion(version);
        setLoadingConfig(true);

        try {
            const config = await onVersionSelect(version);
            setAgentConfig(config);
        } catch (error) {
            console.error("Failed to load agent config:", error);
            setAgentConfig(null);
        } finally {
            setLoadingConfig(false);
        }
    };

    const getModelName = (modelId: string) => {
        if (!appContext?.aws_bedrock_supported_models) return modelId;

        const regionPrefix = appContext.aws_project_region.split("-")[0];

        for (const [label, templateValue] of Object.entries(
            appContext.aws_bedrock_supported_models,
        )) {
            const processedValue = templateValue.replace("[REGION-PREFIX]", regionPrefix);
            if (processedValue === modelId) {
                return label;
            }
        }

        return modelId; // fallback to showing the ID if no match found
    };

    useEffect(() => {
        if (visible && versions.length > 0 && !selectedVersion) {
            // First try to find a version with DEFAULT qualifier
            const defaultVersion = versions.find((v) => v.qualifiers.includes("DEFAULT"));

            const versionToSelect = defaultVersion ? defaultVersion.version : versions[0].version;
            handleVersionChange(versionToSelect);
        }
    }, [visible, versions]);

    const toolTableItems =
        agentConfig?.tools.map((toolName) => ({
            name: toolName,
            parameters: agentConfig.toolParameters[toolName] || {},
        })) || [];

    return (
        <Modal
            visible={visible}
            onDismiss={onDismiss}
            header={`View Agent: ${agentName}`}
            size="large"
            footer={
                <Box float="right">
                    <Button onClick={onDismiss}>Close</Button>
                </Box>
            }
        >
            <SpaceBetween direction="vertical" size="l">
                <FormField label="Version" constraintText="Select version to view details">
                    <Select
                        selectedOption={
                            selectedVersion
                                ? (() => {
                                      const foundVersion = versions.find(
                                          (v) => v.version === selectedVersion,
                                      );
                                      const hasQualifiers =
                                          foundVersion?.qualifiers &&
                                          foundVersion.qualifiers.length > 0;
                                      return {
                                          label: hasQualifiers
                                              ? `${selectedVersion} (${foundVersion.qualifiers.join(", ")})`
                                              : selectedVersion,
                                          value: selectedVersion,
                                      };
                                  })()
                                : null
                        }
                        onChange={({ detail }) =>
                            handleVersionChange(detail.selectedOption?.value || "")
                        }
                        options={versions.map((v) => ({
                            label:
                                v.qualifiers.length > 0
                                    ? `${v.version} (${v.qualifiers.join(", ")})`
                                    : v.version,
                            value: v.version,
                        }))}
                        placeholder="Select version"
                    />
                </FormField>

                {loadingConfig ? (
                    <Box textAlign="center">Loading configuration...</Box>
                ) : agentConfig ? (
                    <SpaceBetween direction="vertical" size="m">
                        <FormField label="Model Configuration">
                            <Box fontSize="body-s">
                                <div style={{ marginBottom: "8px" }}>
                                    <strong>Model:</strong>{" "}
                                    {getModelName(agentConfig.modelInferenceParameters.modelId)}
                                </div>
                                <div>
                                    <strong>Parameters:</strong>
                                </div>
                                <pre
                                    style={{
                                        fontSize: "12px",
                                        margin: "4px 0 0 16px",
                                        whiteSpace: "pre-wrap",
                                        fontFamily: "monospace",
                                    }}
                                >
                                    {JSON.stringify(
                                        agentConfig.modelInferenceParameters.parameters,
                                        null,
                                        2,
                                    )}
                                </pre>
                            </Box>
                        </FormField>

                        <FormField label="Agent Instructions">
                            <Textarea value={agentConfig.instructions} disabled rows={6} />
                        </FormField>

                        <FormField label="Tools and Parameters">
                            <Table
                                items={toolTableItems}
                                columnDefinitions={[
                                    {
                                        id: "name",
                                        header: "Tool Name",
                                        cell: (item) => item.name,
                                        isRowHeader: true,
                                    },
                                    {
                                        id: "parameters",
                                        header: "Parameters",
                                        cell: (item) =>
                                            Object.keys(item.parameters).length > 0 ? (
                                                <pre
                                                    style={{
                                                        fontSize: "12px",
                                                        margin: 0,
                                                        whiteSpace: "pre-wrap",
                                                        fontFamily: "monospace",
                                                    }}
                                                >
                                                    {JSON.stringify(item.parameters, null, 2)}
                                                </pre>
                                            ) : (
                                                "None"
                                            ),
                                    },
                                ]}
                                empty={
                                    <Box textAlign="center" color="inherit">
                                        <Box variant="strong">No tools configured</Box>
                                    </Box>
                                }
                            />
                        </FormField>
                    </SpaceBetween>
                ) : null}
            </SpaceBetween>
        </Modal>
    );
}
