// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
"use client";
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
    CodeEditor,
} from "@cloudscape-design/components";

import { CodeEditorProps } from "@cloudscape-design/components/code-editor";

import { createConfiguration as createConfigurationMut } from "../../graphql/mutations";
import { useTranslation } from "react-i18next";

import "ace-code/styles/ace.css";
import "ace-code/styles/theme/cloud_editor.css";
import "ace-code/styles/theme/cloud_editor_dark.css";
import { aceLoader } from "./ace";
import { StorageHelper } from "../../common/helpers/storage-helper";
import { Mode } from "@cloudscape-design/global-styles";

const codeeditor_i18nStrings = {
    loadingState: "Loading code editor",
    errorState: "There was an error loading the code editor.",
    errorStateRecovery: "Retry",

    editorGroupAriaLabel: "Code editor",
    statusBarGroupAriaLabel: "Status bar",

    cursorPosition: (row: number, column: number) => `Ln ${row}, Col ${column}`,
    errorsTab: "Errors",
    warningsTab: "Warnings",
    preferencesButtonAriaLabel: "Preferences",

    paneCloseButtonAriaLabel: "Close",

    preferencesModalHeader: "Preferences",
    preferencesModalCancel: "Cancel",
    preferencesModalConfirm: "Confirm",
    preferencesModalWrapLines: "Wrap lines",
    preferencesModalTheme: "Theme",
    preferencesModalLightThemes: "Light themes",
    preferencesModalDarkThemes: "Dark themes",
};
export interface ConfigurationManagerProps {
    visible: boolean;
    setVisible: (visible: boolean) => void;
}

export default function ConfigurationManager(props: ConfigurationManagerProps) {
    const [configName, setConfigName] = useState<string>("");
    const [configData, setConfigData] = useState<string | null>("");
    const [agentModeActivated, setAgentModeActivated] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [error, setError] = useState("");
    const [errorFileLoad, setErrorFileLoad] = useState("");
    const { t } = useTranslation("LOGOS");

    const [preferences, setPreferences] = useState<CodeEditorProps.Preferences>({
        theme: StorageHelper.getTheme() === Mode.Light ? "cloud_editor" : "cloud_editor_dark",
        wrapLines: false, // This is required
    });

    // Add an effect to listen for theme changes
    useEffect(() => {
        const handleThemeChange = (e: CustomEvent<Mode>) => {
            setPreferences((prev) => ({
                ...prev,
                theme: e.detail === Mode.Light ? "cloud_editor" : "cloud_editor_dark",
            }));
        };

        window.addEventListener("themeChange", handleThemeChange as EventListener);

        return () => {
            window.removeEventListener("themeChange", handleThemeChange as EventListener);
        };
    }, []);

    const [ace, setAce] = useState(undefined);

    useEffect(() => {
        aceLoader
            .load()
            .then((aceEditor) => {
                if (aceEditor !== null) {
                    setAce(aceEditor);
                }
            })
            .catch((error: Error) => {
                console.error("Failed to load Ace editor:", error);
            });
    }, []);

    const client = generateClient();

    useEffect(() => {
        if (props.visible) {
            setConfigName("");
            setConfigData(null);
            setFile(null);
            setError("");
            setErrorFileLoad("");
        }
    }, [props.visible]);

    const formatJson = () => {
        try {
            const jsonData = JSON.parse(configData as string);
            const jsonString = JSON.stringify(jsonData, null, 4);
            setConfigData(jsonString);
            setError("");
        } catch (err) {
            setError("Invalid JSON file format");
        }
    };

    const handleFileUpload: FileUploadProps["onChange"] = ({ detail }) => {
        setError("");
        setErrorFileLoad("");
        const [uploadedFile] = detail.value;

        if (uploadedFile) {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const jsonData = JSON.parse(e.target?.result as string);
                    const jsonString = JSON.stringify(jsonData, null, 4);
                    setConfigData(jsonString);
                    setFile(uploadedFile);
                } catch (err) {
                    setErrorFileLoad("Invalid JSON file format");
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

                    <CodeEditor
                        ace={ace}
                        value={configData ?? ""}
                        language="json"
                        loading={false}
                        preferences={preferences}
                        onPreferencesChange={(event) => setPreferences(event.detail)}
                        i18nStrings={codeeditor_i18nStrings}
                        themes={{ light: ["cloud_editor"], dark: ["cloud_editor_dark"] }}
                        onChange={({ detail }) => setConfigData(detail.value)}
                    />

                    <SpaceBetween direction="vertical" size="s" alignItems="end">
                        <Button iconName="gen-ai" onClick={formatJson}>
                            Format
                        </Button>
                    </SpaceBetween>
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
                        errorText={errorFileLoad}
                        showFileLastModified
                        showFileSize
                        showFileThumbnail
                    />

                    {error && (
                        <Alert type="error" header="Configuration Error">
                            {error}
                        </Alert>
                    )}
                </SpaceBetween>
            </Container>
        </Modal>
    );
}
