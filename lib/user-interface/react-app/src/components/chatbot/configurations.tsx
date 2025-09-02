// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { useCollection } from "@cloudscape-design/collection-hooks";
import {
    Alert,
    Box,
    Button,
    ButtonDropdown,
    CollectionPreferences,
    Header,
    Modal,
    Pagination,
    Select,
    SpaceBetween,
    Table,
    TableProps,
} from "@cloudscape-design/components";
import { generateClient } from "aws-amplify/api";
import { useCallback, useContext, useEffect, useState } from "react";
import { Configuration } from "../../API";
import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";
import { listConfigurations as listConfigurationsQuery } from "../../graphql/queries";
import KnowledgeBaseConfigurationWizard from "../wizard/kb-inference-wizard";

import {
    createConfiguration as createConfigurationMut,
    deleteConfiguration as deleteConfigurationMut,
    shareConfiguration as shareConfigurationMut,
    updateFavoriteConfiguration as updateFavoriteConfigurationMut,
} from "../../graphql/mutations";

import { InferenceConfigurationManager } from "../admin/configure/inference-config";
import { InferenceConfig } from "../admin/configure/types";

import { useTranslation } from "react-i18next";
import styles from "../../styles/chat.module.scss";

import { ExecutionMode } from "../admin/configure/types";
import BedrockAgentConfigurationWizard from "../wizard/bedrock-agent-wizard";
import StrandsAgentRunnerWizard from "../wizard/strands-agent-runner-wizard";

export interface ConfigurationsProps {
    readonly toolsOpen: boolean;
}

export default function Configurations(props: ConfigurationsProps) {
    const appContext = useContext(AppContext);
    const [configurations, setConfigurations] = useState<Configuration[]>([]);
    const [selectedItems, setSelectedItems] = useState<Configuration[]>([]);
    const [preferences, setPreferences] = useState({ pageSize: 20 });
    const [isLoading, setIsLoading] = useState(true);
    const [globalError, setGlobalError] = useState<string | undefined>(undefined);
    const [showModalDelete, setShowModalDelete] = useState(false);
    const [showModalShare, setShowModalShare] = useState(false);

    const [selectedType, setSelectedType] = useState<string | null>(null);
    const [selectedMode, setSelectedMode] = useState<string | null>(null);
    const resetConfigDialogValue: InferenceConfig = {
        visible: false,
        id: "",
        value: "",
        executionMode: ExecutionMode.BEDROCK_KB,
    };
    const [configDialog, setConfigDialog] = useState<InferenceConfig>(resetConfigDialogValue);

    // Inference configuration Wizard
    const [showWizard, setShowWizard] = useState(false);
    const [showAgentWizard, setShowAgentWizard] = useState(false);
    const [showStrandsWizard, setShowStrandsWizard] = useState(false);

    const [showNewConfigModal, setShowNewConfigModal] = useState(false);
    const [newConfigType, setNewConfigType] = useState<string>("");

    const { t } = useTranslation("LOGOS");

    const apiClient = generateClient();

    const { items, collectionProps, paginationProps } = useCollection(configurations, {
        filtering: {
            empty: (
                <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
                    <SpaceBetween size="m">
                        <b>{t("CHATBOT.CONFIGURATION.NO_MATCH_MSG")}</b>
                    </SpaceBetween>
                </Box>
            ),
            filteringFunction: (item) => {
                // If no filters are selected, show all items
                if (!selectedType && !selectedMode) return true;

                // Check type filter
                const typeMatches = !selectedType || item.isCustom === (selectedType === "custom");

                // Check mode filter
                const modeMatches = !selectedMode || item.executionMode === selectedMode;

                // Item must match all active filters
                return typeMatches && modeMatches;
            },
        },
        pagination: { pageSize: preferences.pageSize },
        selection: {},
        sorting: {
            defaultState: {
                sortingColumn: {
                    sortingField: "id",
                },
                isDescending: false,
            },
        },
    });

    const listConfigurations = useCallback(async () => {
        if (!appContext) return;

        try {
            setGlobalError(undefined);
            const result = await apiClient.graphql({
                query: listConfigurationsQuery,
            });
            setConfigurations(result.data!.listConfigurations);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
            setGlobalError(Utils.getErrorMessage(error));
        }
    }, [appContext]);

    useEffect(() => {
        if (!appContext) return;

        (async () => {
            setIsLoading(true);
            await listConfigurations();
            setIsLoading(false);
        })();
    }, [appContext, listConfigurations, props.toolsOpen]);

    useEffect(() => {
        if (configDialog.visible) return;
        if (!appContext) return;

        (async () => {
            setIsLoading(true);
            await listConfigurations();
            setIsLoading(false);
        })();
    }, [configDialog.visible]);

    const deleteSelectedConfigurations = async () => {
        if (!appContext) return;

        setIsLoading(true);
        await Promise.all(
            selectedItems.map((s) =>
                apiClient.graphql({
                    query: deleteConfigurationMut,
                    variables: { configName: s.id },
                }),
            ),
        );
        await listConfigurations();
        setIsLoading(false);
        setShowModalDelete(false);
        setSelectedItems([]);
    };

    const handleShare = async () => {
        if (selectedItems.length === 0) return;

        try {
            await Promise.all(
                selectedItems.map((s) =>
                    apiClient.graphql({
                        query: shareConfigurationMut,
                        variables: { configName: s.id },
                    }),
                ),
            );

            setShowModalShare(false);
            setIsLoading(true);
            await listConfigurations();
            setIsLoading(false);
            setSelectedItems([]);
        } catch (error) {
            console.error("Error while sharing configuration:", error);
        }
    };

    const handleSetFavorite = async () => {
        if (selectedItems.length !== 1) return;

        try {
            await apiClient.graphql({
                query: updateFavoriteConfigurationMut,
                variables: { configName: selectedItems[0].id },
            });

            setIsLoading(true);
            await listConfigurations();
            setIsLoading(false);
            setSelectedItems([]);
        } catch (error) {
            console.error("Error setting favorite configuration:", error);
        }
    };

    // --- Modals --- //

    const shareModal = (
        <Modal
            visible={showModalShare}
            onDismiss={() => setShowModalShare(false)}
            header="Share configuration with other users"
            closeAriaLabel="Close modal"
            footer={
                <Box float="right">
                    <SpaceBetween direction="horizontal" size="xs">
                        <Button variant="link" onClick={() => setShowModalShare(false)}>
                            Cancel
                        </Button>
                        <Button variant="primary" onClick={handleShare}>
                            Share
                        </Button>
                    </SpaceBetween>
                </Box>
            }
        >
            {selectedItems.length > 1
                ? `Are you sure that you want to make ${selectedItems.length} configurations visible to other users ?`
                : selectedItems.length === 1
                  ? `Are you sure that you want to make visible the configuration [${selectedItems[0].id}] to other users?`
                  : "Placeholder"}
        </Modal>
    );

    // Add this new modal before the existing shareModal:
    const newConfigModal = (
        <Modal
            visible={showNewConfigModal}
            onDismiss={() => {
                setShowNewConfigModal(false);
                setNewConfigType("");
            }}
            header="New Configuration"
            closeAriaLabel="Close modal"
            footer={
                <Box float="right">
                    <SpaceBetween direction="horizontal" size="xs">
                        <Button
                            variant="link"
                            onClick={() => {
                                setShowNewConfigModal(false);
                                setNewConfigType("");
                            }}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="primary"
                            disabled={!newConfigType}
                            onClick={() => {
                                if (newConfigType === "bedrock-kb") {
                                    setShowWizard(true);
                                } else if (newConfigType === "bedrock-agent") {
                                    setShowAgentWizard(true);
                                } else if (newConfigType === "strands-agent") {
                                    setShowStrandsWizard(true); // You'll need to add this state
                                }
                                setShowNewConfigModal(false);
                                setNewConfigType("");
                            }}
                        >
                            Continue
                        </Button>
                    </SpaceBetween>
                </Box>
            }
        >
            <SpaceBetween direction="vertical" size="s">
                <div
                    onClick={() => setNewConfigType("bedrock-kb")}
                    className={`${styles.selectableCard} ${newConfigType === "bedrock-kb" ? styles.selected : ""}`}
                >
                    <Box variant="h3">Bedrock Knowledge Base</Box>
                    <Box variant="p" color="text-body-secondary">
                        Create a configuration to chat with documents in a Knowledge Base.
                    </Box>
                </div>
                <div
                    onClick={() => setNewConfigType("bedrock-agent")}
                    className={`${styles.selectableCard} ${newConfigType === "bedrock-agent" ? styles.selected : ""}`}
                >
                    <Box variant="h3">Bedrock Agent</Box>
                    <Box variant="p" color="text-body-secondary">
                        Create a configuration to chat with an Amazon Bedrock Agent with access to
                        your Knowledge Bases.
                    </Box>
                </div>
                <div
                    onClick={() => setNewConfigType("strands-agent")}
                    className={`${styles.selectableCard} ${newConfigType === "strands-agent" ? styles.selected : ""}`}
                >
                    <Box variant="h3">Strands Agent</Box>
                    <Box variant="p" color="text-body-secondary">
                        Create a configuration to chat with a Strands Agent.
                    </Box>
                </div>
            </SpaceBetween>
        </Modal>
    );

    return (
        <>
            <Modal
                onDismiss={() => setShowModalDelete(false)}
                visible={showModalDelete}
                footer={
                    <Box float="right">
                        <SpaceBetween direction="horizontal" size="xs">
                            {" "}
                            <Button variant="link" onClick={() => setShowModalDelete(false)}>
                                {t("CHATBOT.CONFIGURATION.CANCEL_BUTTON")}
                            </Button>
                            <Button variant="primary" onClick={deleteSelectedConfigurations}>
                                {t("CHATBOT.CONFIGURATION.OK_BUTTON")}
                            </Button>
                        </SpaceBetween>
                    </Box>
                }
                header={"Delete configuration"}
            >
                {selectedItems.length > 1
                    ? `Do you want to delete ${selectedItems.length} configurations?`
                    : selectedItems.length === 1
                      ? `Do you want to delete the ${
                            selectedItems[0].isCustom ? "Private" : "Public"
                        } configuration ${selectedItems[0].id}?`
                      : "Delete the selected config?"}
            </Modal>
            {globalError && (
                <Alert
                    i18nStrings={{
                        errorIconAriaLabel: "Error",
                    }}
                    type="error"
                    header="Unable to load the configurations."
                >
                    {globalError}
                </Alert>
            )}
            <Table
                {...collectionProps}
                variant="full-page"
                items={items}
                onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
                selectedItems={selectedItems}
                selectionType="multi"
                trackBy="id"
                empty={
                    <Box margin={{ vertical: "xs" }} textAlign="center" color="inherit">
                        <SpaceBetween size="m">
                            <b>{t("CHATBOT.CONFIGURATION.EMPTY_MSG")}</b>
                        </SpaceBetween>
                    </Box>
                }
                ariaLabels={{
                    selectionGroupLabel: "Items selection",
                    allItemsSelectionLabel: ({ selectedItems }) =>
                        `${selectedItems.length} ${
                            selectedItems.length === 1 ? "item" : "items"
                        } selected`,
                    // @ts-expect-error no-unused-var
                    itemSelectionLabel: (e, item) => item.name,
                }}
                pagination={<Pagination {...paginationProps} />}
                loadingText="Loading configurations"
                loading={isLoading}
                resizableColumns
                stickyHeader={true}
                preferences={
                    <CollectionPreferences
                        onConfirm={({ detail }) =>
                            setPreferences({ pageSize: detail.pageSize ?? 20 })
                        }
                        title="Preferences"
                        confirmLabel="Confirm"
                        cancelLabel="Cancel"
                        preferences={preferences}
                        pageSizePreference={{
                            title: "Page size",
                            options: [
                                { value: 10, label: "10" },
                                { value: 20, label: "20" },
                                { value: 50, label: "50" },
                            ],
                        }}
                    />
                }
                header={
                    <Header
                        description="List of inference configurations"
                        variant="awsui-h1-sticky"
                        actions={
                            <SpaceBetween direction="horizontal" size="m" alignItems="center">
                                <InferenceConfigurationManager
                                    configDialog={configDialog}
                                    setConfigDialog={setConfigDialog}
                                />
                                <Button
                                    iconAlt="Add config"
                                    iconName="add-plus"
                                    variant="inline-link"
                                    onClick={() => setShowNewConfigModal(true)}
                                >
                                    {t("CHATBOT.CONFIGURATION.NEW_BUTTON")}
                                </Button>
                                <Button
                                    iconAlt="Refresh list"
                                    iconName="refresh"
                                    variant="inline-link"
                                    onClick={async () => {
                                        setIsLoading(true);
                                        await listConfigurations();
                                        setIsLoading(false);
                                    }}
                                >
                                    {t("CHATBOT.CONFIGURATION.REFRESH_BUTTON")}
                                </Button>
                                <Button
                                    iconAlt="View config"
                                    iconName="view-full"
                                    variant="inline-link"
                                    disabled={selectedItems.length != 1}
                                    onClick={() => {
                                        if (selectedItems.length === 0) return;

                                        const selectedItem = selectedItems[0];
                                        if (!selectedItem?.value) {
                                            console.error("Selected item has no value");
                                            return;
                                        }

                                        try {
                                            const parsedValue = JSON.parse(
                                                selectedItem.value as string,
                                            );
                                            const formattedValue = JSON.stringify(
                                                parsedValue,
                                                null,
                                                4,
                                            );

                                            setConfigDialog(
                                                (previousConfigDialog: InferenceConfig) => ({
                                                    ...previousConfigDialog,
                                                    visible: true,
                                                    id: selectedItem.id || "",
                                                    value: formattedValue,
                                                    executionMode: selectedItem.executionMode
                                                        ? (selectedItem.executionMode as ExecutionMode)
                                                        : ExecutionMode.BEDROCK_KB,
                                                }),
                                            );
                                        } catch (error) {
                                            console.error(
                                                "Error parsing configuration value:",
                                                error,
                                            );
                                        }
                                    }}
                                >
                                    {t("CHATBOT.CONFIGURATION.VIEW_BUTTON")}
                                </Button>
                                <Button
                                    iconAlt="Share config"
                                    iconName="share"
                                    variant="inline-link"
                                    disabled={
                                        selectedItems.length == 0 ||
                                        selectedItems.some((item) => !item.isCustom)
                                    }
                                    onClick={() => setShowModalShare(true)}
                                >
                                    {"Share"}
                                </Button>
                                <Button
                                    iconAlt="Set as favorite"
                                    iconName="star"
                                    variant="inline-link"
                                    disabled={selectedItems.length !== 1}
                                    onClick={handleSetFavorite}
                                >
                                    {"Set as favorite"}
                                </Button>

                                <Button
                                    disabled={
                                        selectedItems.length == 0 ||
                                        selectedItems.some((item) => !item.isCustom)
                                    }
                                    disabledReason="Public configurations cannot be deleted."
                                    iconAlt="Delete"
                                    iconName="remove"
                                    variant="inline-link"
                                    onClick={() => {
                                        if (selectedItems.length > 0) setShowModalDelete(true);
                                    }}
                                >
                                    {t("CHATBOT.CONFIGURATION.DELETE_BUTTON")}
                                </Button>
                            </SpaceBetween>
                        }
                    ></Header>
                }
                filter={
                    <div className={styles.filter_input_container}>
                        <div className={styles.select_filter}>
                            <Select
                                data-testid="type-filter"
                                inlineLabelText="Filter by type"
                                selectedOption={
                                    selectedType
                                        ? {
                                              label:
                                                  selectedType === "custom" ? "Private" : "Public",
                                              value: selectedType,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    setSelectedType(detail.selectedOption?.value || null)
                                }
                                options={[
                                    { label: "All", value: "" },
                                    { label: "Private", value: "custom" },
                                    { label: "Public", value: "default" },
                                ]}
                                selectedAriaLabel="Selected"
                                expandToViewport={true}
                            />
                        </div>
                        <div className={styles.select_filter}>
                            <Select
                                data-testid="mode-filter"
                                inlineLabelText="Filter by mode"
                                selectedOption={
                                    selectedMode
                                        ? {
                                              label:
                                                  selectedMode === "bedrock-agent"
                                                      ? "Bedrock Agent"
                                                      : selectedMode === "strands-agent"
                                                        ? "Strands Agent"
                                                        : "Bedrock Knowledge Base",
                                              value: selectedMode,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    setSelectedMode(detail.selectedOption?.value || null)
                                }
                                options={[
                                    { label: "All", value: "" },
                                    { label: "Bedrock Agent", value: "BEDROCK_AGENT" },
                                    { label: "Bedrock Knowledge Base", value: "BEDROCK_KB" },
                                    { label: "Strands Agent", value: "STRANDS_AGENT" },
                                ]}
                                selectedAriaLabel="Selected"
                                expandToViewport={true}
                            />
                        </div>
                    </div>
                }
                columnDefinitions={
                    [
                        {
                            id: "name",
                            header: "Name",
                            sortingField: "id",
                            cell: (e: Configuration) => {
                                return e.isFavorite ? `${e.id} ⭐` : e.id;
                            },
                            isRowHeader: true,
                        },
                        {
                            id: "type",
                            header: "Type",
                            sortingField: "isCustom",
                            cell: (e: Configuration) => (e.isCustom ? "Private" : "Public"),
                            isRowHeader: true,
                        },
                        {
                            id: "mode",
                            header: "Mode",
                            sortingField: "executionMode",
                            cell: (e: Configuration) => {
                                switch (e.executionMode) {
                                    case ExecutionMode.BEDROCK_AGENT:
                                        return "Bedrock Agent";
                                    case ExecutionMode.STRANDS_AGENT:
                                        return "Strands Agent";
                                    default:
                                        return "Bedrock Knowledge Base";
                                }
                            },
                            isRowHeader: true,
                        },
                        {
                            id: "actions",
                            header: "Actions",
                            cell: (e: Configuration) => (
                                <ButtonDropdown
                                    variant="inline-icon"
                                    ariaLabel={`${e.id} actions`}
                                    expandToViewport={true}
                                    items={[
                                        {
                                            id: "view",
                                            text: "View configuration",
                                        },
                                        {
                                            id: "copy",
                                            text: "Copy configuration",
                                        },
                                        {
                                            id: "share",
                                            text: "Share configuration",
                                            disabled: !e.isCustom,
                                        },
                                        {
                                            id: "delete",
                                            text: "Delete",
                                            disabled: !e.isCustom,
                                        },
                                    ]}
                                    onItemClick={({ detail }) => {
                                        switch (detail.id) {
                                            case "delete":
                                                setSelectedItems([e]);
                                                setShowModalDelete(true);
                                                break;
                                            case "view":
                                                setConfigDialog((previousConfigDialog) => ({
                                                    ...previousConfigDialog,
                                                    visible: true,
                                                    id: e.id,
                                                    value: JSON.stringify(
                                                        JSON.parse(e.value as string),
                                                        null,
                                                        4,
                                                    ),
                                                    executionMode:
                                                        (e.executionMode as ExecutionMode) ||
                                                        ExecutionMode.BEDROCK_KB,
                                                }));
                                                break;
                                            case "copy":
                                                navigator.clipboard
                                                    .writeText(e.value)
                                                    .then(() => {
                                                        // Optional: Add success notification here
                                                        console.log(
                                                            "Configuration copied to clipboard",
                                                        );
                                                    })
                                                    .catch((err) => {
                                                        // Optional: Add error handling here
                                                        console.error(
                                                            "Failed to copy configuration:",
                                                            err,
                                                        );
                                                    });
                                                break;
                                            case "share":
                                                setSelectedItems([e]);
                                                setShowModalShare(true);
                                                break;
                                        }
                                    }}
                                />
                            ),
                        },
                    ] as TableProps.ColumnDefinition<Configuration>[]
                }
            />
            {shareModal}
            {newConfigModal}
            {showWizard && (
                <KnowledgeBaseConfigurationWizard
                    onSubmit={async (config) => {
                        try {
                            await apiClient.graphql({
                                query: createConfigurationMut,
                                variables: {
                                    configName: config.name,
                                    configValue: JSON.stringify({ ...config, name: undefined }),
                                    executionMode: ExecutionMode.BEDROCK_KB.valueOf(),
                                },
                            });
                            setShowWizard(false);
                            await listConfigurations(); // Refresh the list
                        } catch (error) {
                            console.error("Error creating configuration:", error);
                        }
                    }}
                    onCancel={() => setShowWizard(false)}
                />
            )}
            {showAgentWizard && (
                <BedrockAgentConfigurationWizard
                    onSubmit={async (config) => {
                        try {
                            await apiClient.graphql({
                                query: createConfigurationMut,
                                variables: {
                                    configName: config.name,
                                    configValue: JSON.stringify({ ...config, name: undefined }),
                                    executionMode: ExecutionMode.BEDROCK_AGENT.valueOf(),
                                },
                            });
                            setShowAgentWizard(false);
                            await listConfigurations(); // Refresh the list
                        } catch (error) {
                            console.error("Error creating configuration:", error);
                        }
                    }}
                    onCancel={() => setShowAgentWizard(false)}
                />
            )}
            {showStrandsWizard && (
                <StrandsAgentRunnerWizard
                    onSubmit={async (config) => {
                        try {
                            await apiClient.graphql({
                                query: createConfigurationMut,
                                variables: {
                                    configName: config.name,
                                    configValue: JSON.stringify(config.value),
                                    executionMode: ExecutionMode.STRANDS_AGENT.valueOf(),
                                },
                            });
                            setShowStrandsWizard(false);
                            await listConfigurations();
                        } catch (error) {
                            console.error("Error creating configuration:", error);
                        }
                    }}
                    onCancel={() => setShowStrandsWizard(false)}
                />
            )}
        </>
    );
}
