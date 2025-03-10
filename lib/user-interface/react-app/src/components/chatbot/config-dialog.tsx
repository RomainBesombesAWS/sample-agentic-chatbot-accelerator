/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { generateClient } from "aws-amplify/api";
import { useState, useEffect } from "react";
import {
    Alert,
    Box,
    Button,
    Container,
    FileUpload,
    FileUploadProps,
    Input,
    Modal,
    SpaceBetween,
    Toggle,
} from "@cloudscape-design/components";

import { createConfiguration as createConfigurationMut } from "../../graphql/mutations";
import { useTranslation } from "react-i18next";

export interface ConfigurationManagerProps {
    visible: boolean;
    setVisible: (visible: boolean) => void;
}

export default function ConfigurationManager(props: ConfigurationManagerProps) {
    const [configName, setConfigName] = useState<string>("");
    const [configData, setConfigData] = useState<string | null>(null);
    const [agentModeActivated, setAgentModeActivated] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [error, setError] = useState("");
    const { t } = useTranslation("LOGOS");

    const client = generateClient();

    useEffect(() => {
        if (props.visible) {
            setConfigName("");
            setConfigData(null);
            setFile(null);
            setError("");
        }
    }, [props.visible]);

    const handleFileUpload: FileUploadProps["onChange"] = ({ detail }) => {
        setError("");
        const [uploadedFile] = detail.value;

        if (uploadedFile) {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const jsonData = JSON.parse(e.target?.result as string);
                    const jsonString = JSON.stringify(jsonData, null);
                    setConfigData(jsonString);
                    setFile(uploadedFile);
                } catch (err) {
                    setError("Invalid JSON file format");
                    setFile(null);
                }
            };
            reader.readAsText(uploadedFile);
        }
    };

    const addConfiguration = async () => {
        if (!configName || !configData) return;

        let mutationSuccessful = false;

        try {
            const response = await client.graphql({
                query: createConfigurationMut,
                variables: {
                    configName: configName,
                    configValue: configData,
                    isAgenticMode: agentModeActivated,
                },
            });
            mutationSuccessful = response.data.createConfiguration;

            if (!mutationSuccessful) {
                setError("Configuration is not valid");
            }
        } catch (err) {
            console.error("Mutation error:", err);
        }
        if (mutationSuccessful) {
            props.setVisible(false);
        }
    };

    const cancelChanges = () => {
        setConfigName("");
        setConfigData(null);
        setFile(null);
        props.setVisible(false);
    };

    return (
        <Modal
            onDismiss={() => props.setVisible(false)}
            visible={props.visible}
            footer={
                <Box float="right">
                    <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                        <Button variant="link" onClick={cancelChanges}>
                            {t("CHATBOT.CONFIGURATION.CANCEL_BUTTON")}
                        </Button>
                        <Button
                            variant="primary"
                            onClick={addConfiguration}
                            disabled={!configName || !configData}
                        >
                            {t("CHATBOT.CONFIGURATION.SAVE_BUTTON")}
                        </Button>
                    </SpaceBetween>
                </Box>
            }
            header="Configuration"
        >
            <Container header="Configuration Manager">
                <SpaceBetween size="m">
                    <Input
                        ariaLabel="Configuration Name"
                        value={configName}
                        onChange={({ detail }) => setConfigName(detail.value)}
                        placeholder="Enter configuration name"
                    />

                    <Toggle
                        onChange={({ detail }) => setAgentModeActivated(detail.checked)}
                        checked={agentModeActivated}
                    >
                        Agentic mode
                    </Toggle>

                    <FileUpload
                        onChange={handleFileUpload}
                        value={file ? [file] : []}
                        i18nStrings={{
                            uploadButtonText: (e) => (e ? "Choose files" : "Choose file"),
                            dropzoneText: (e) =>
                                e ? "Drop files to upload" : "Drop file to upload",
                            removeFileAriaLabel: (e) => `Remove file ${e + 1}`,
                            limitShowFewer: "Show fewer files",
                            limitShowMore: "Show more files",
                            errorIconAriaLabel: "Error",
                            warningIconAriaLabel: "Warning",
                        }}
                        accept=".json"
                        constraintText="Only JSON files accepted"
                        errorText={error}
                        showFileLastModified
                        showFileSize
                        showFileThumbnail
                    />

                    {error && (
                        <Alert type="error" header="Upload Error">
                            {error}
                        </Alert>
                    )}
                </SpaceBetween>
            </Container>
        </Modal>
    );
}
