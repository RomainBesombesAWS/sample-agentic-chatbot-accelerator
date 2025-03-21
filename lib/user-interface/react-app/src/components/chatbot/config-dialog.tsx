// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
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
    CopyToClipboard,
} from "@cloudscape-design/components";

import { CodeEditorProps } from "@cloudscape-design/components/code-editor";
import { Configuration, CreateConfigurationResponse } from "../../API";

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

export interface ConfigDialog extends Omit<Configuration, "isCustom" | "__typename"> {
    visible: boolean;
}

export interface ConfigurationManagerProps {
    configDialog: ConfigDialog;
    setConfigDialog: React.Dispatch<React.SetStateAction<ConfigDialog>>;
}

export default function ConfigurationManager(props: ConfigurationManagerProps) {
    const [file, setFile] = useState<File | null>(null);
    const [error, setError] = useState("");
    const [errorFileLoad, setErrorFileLoad] = useState("");
    const { t } = useTranslation("LOGOS");

    const [preferences, setPreferences] = useState<CodeEditorProps.Preferences>({
        theme: StorageHelper.getTheme() === Mode.Light ? "cloud_editor" : "cloud_editor_dark",
        wrapLines: true,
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

    const formatJson = () => {
        try {
            const jsonData = JSON.parse(props.configDialog.value as string);
            const jsonString = JSON.stringify(jsonData, null, 4);
            props.setConfigDialog((previousConfigDialog) => ({
                ...previousConfigDialog,
                value: jsonString,
            }));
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
                    props.setConfigDialog((previousConfigDialog) => ({
                        ...previousConfigDialog,
                        value: jsonString,
                    }));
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
        if (!props.configDialog.id || !props.configDialog.value) return;

        let mutationSuccessful = CreateConfigurationResponse.UNKNOWN_ERROR;

        try {
            const response = await client.graphql({
                query: createConfigurationMut,
                variables: {
                    configName: props.configDialog.id,
                    configValue: props.configDialog.value,
                    isAgenticMode: props.configDialog.agentMode,
                },
            });
            mutationSuccessful = response.data.createConfiguration;
            console.log(mutationSuccessful);

            if (mutationSuccessful === CreateConfigurationResponse.INVALID_NAME) {
                setError(
                    "Configuration name already exists. Please choose a different name for your configuration."
                );
            } else if (mutationSuccessful === CreateConfigurationResponse.INVALID_CONFIG) {
                setError(
                    "Invalid configuration format. Please verify that all required fields are properly filled and try again."
                );
            } else if (mutationSuccessful === CreateConfigurationResponse.UNKNOWN_ERROR) {
                setError(
                    "Unable to save the configuration. Please try again later or contact support if the problem persists."
                );
            }
        } catch (err) {
            console.error("Mutation error:", err);
            setError(
                "An unexpected error occurred while saving your configuration. Please try again or contact support if the issue persists."
            );
        }
        if (mutationSuccessful === CreateConfigurationResponse.SUCCESSFUL) {
            props.setConfigDialog((previousConfigDialog) => ({
                ...previousConfigDialog,
                visible: false,
            }));
        }
    };

    const cancelChanges = () => {
        props.setConfigDialog((previousConfigDialog) => ({
            ...previousConfigDialog,
            id: "",
            value: "",
            visible: false,
        }));
        setError("");
        setFile(null);
    };

    return (
        <Modal
            onDismiss={() => {
                props.setConfigDialog((previousConfigDialog) => ({
                    ...previousConfigDialog,
                    visible: false,
                }));
                setError("");
            }}
            visible={props.configDialog.visible}
            footer={
                <Box float="right">
                    <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                        <Button variant="link" onClick={cancelChanges}>
                            {t("CHATBOT.CONFIGURATION.CANCEL_BUTTON")}
                        </Button>
                        <Button
                            variant="primary"
                            onClick={addConfiguration}
                            disabled={!props.configDialog.id || !props.configDialog.value}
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
                        value={props.configDialog.id}
                        onChange={({ detail }) =>
                            props.setConfigDialog((previousConfigDialog) => ({
                                ...previousConfigDialog,
                                id: detail.value,
                            }))
                        }
                        placeholder="Enter configuration name"
                    />

                    <Toggle
                        onChange={({ detail }) =>
                            props.setConfigDialog((previousConfigDialog) => ({
                                ...previousConfigDialog,
                                agentMode: detail.checked,
                            }))
                        }
                        checked={props.configDialog.agentMode ?? false}
                    >
                        Agentic mode
                    </Toggle>

                    <CodeEditor
                        ace={ace}
                        value={props.configDialog.value ?? ""}
                        language="json"
                        loading={false}
                        preferences={preferences}
                        onPreferencesChange={(event) => setPreferences(event.detail)}
                        i18nStrings={codeeditor_i18nStrings}
                        themes={{ light: ["cloud_editor"], dark: ["cloud_editor_dark"] }}
                        onChange={({ detail }) =>
                            props.setConfigDialog((previousConfigDialog) => ({
                                ...previousConfigDialog,
                                value: detail.value,
                            }))
                        }
                    />
                    <SpaceBetween direction="vertical" size="s" alignItems="end">
                        <SpaceBetween direction="horizontal" size="s" alignItems="end">
                            <Button iconName="gen-ai" onClick={formatJson}>
                                Format
                            </Button>
                            <CopyToClipboard
                                copyButtonText="Copy"
                                copyErrorText="Failed"
                                copySuccessText="Configuration Copied"
                                textToCopy={props.configDialog.value}
                            />
                        </SpaceBetween>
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
