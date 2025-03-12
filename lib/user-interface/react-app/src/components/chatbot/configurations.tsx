// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";
import {
    Alert,
    Box,
    SpaceBetween,
    Table,
    Pagination,
    CollectionPreferences,
    Header,
    Button,
    ButtonDropdown,
    TableProps,
    Modal,
    Select,
    CopyToClipboard,
} from "@cloudscape-design/components";
import CodeView from "@cloudscape-design/code-view/code-view";
import JsonHighlightRules from "@cloudscape-design/code-view/highlight/json";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { useState, useEffect, useContext, useCallback } from "react";
import { AppContext } from "../../common/app-context";
import { Configuration } from "../../API";
import { Utils } from "../../common/utils";
import { listConfigurations as listConfigurationsQuery } from "../../graphql/queries";

import { deleteConfiguration as deleteConfigurationMut } from "../../graphql/mutations";

import ConfigurationManager from "./config-dialog";
import { useTranslation } from "react-i18next";
import styles from "../../styles/chat.module.scss";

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
    const [showModalView, setShowModalView] = useState<{
        visible: boolean;
        content: string;
        title: string;
    }>({
        visible: false,
        content: "",
        title: "",
    });

    const [selectedType, setSelectedType] = useState<string | null>(null);
    const [selectedMode, setSelectedMode] = useState<string | null>(null);
    // const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
    const [configDialogVisible, setConfigDialogVisible] = useState(false);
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
                const modeMatches =
                    !selectedMode || item.agentMode === (selectedMode === "agent-true");

                // Item must match all active filters
                return typeMatches && modeMatches;
            },
        },
        pagination: { pageSize: preferences.pageSize },
        selection: {},
        sorting: {
            defaultState: {
                sortingColumn: {
                    sortingField: "id", // Default sort by name
                },
                isDescending: true,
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
        }
    }, [appContext]);

    useEffect(() => {
        if (!appContext) return;

        (async () => {
            setIsLoading(true);
            await listConfigurations();
            setIsLoading(false);
        })();
    }, [appContext, listConfigurations, props.toolsOpen, configDialogVisible]);

    const deleteSelectedConfigurations = async () => {
        if (!appContext) return;

        setIsLoading(true);
        await Promise.all(
            selectedItems.map((s) =>
                apiClient.graphql({
                    query: deleteConfigurationMut,
                    variables: { configName: s.id },
                })
            )
        );
        await listConfigurations();
        setIsLoading(false);
        setShowModalDelete(false);
        setSelectedItems([]);
    };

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
                {selectedItems.length > 0
                    ? `Do you want to delete the ${
                          selectedItems[0].isCustom ? "Custom" : "Default"
                      } configuration ${selectedItems[0].id}?`
                    : "Delete the selected config?"}
            </Modal>
            <Modal
                onDismiss={() =>
                    setShowModalView({
                        visible: false,
                        content: "",
                        title: "",
                    })
                }
                visible={showModalView.visible}
                header={showModalView.title}
            >
                {/* {showModalView.content} */}
                <CodeView
                    content={(() => {
                        try {
                            const parsed = JSON.parse(showModalView.content);
                            return JSON.stringify(parsed, null, 2);
                        } catch (e) {
                            return showModalView.content;
                        }
                    })()}
                    wrapLines
                    lineNumbers
                    highlight={JsonHighlightRules}
                    actions={
                        <CopyToClipboard
                            copyButtonText=""
                            copyErrorText="Configuration failed to copy"
                            copySuccessText="Configuration copied"
                            textToCopy={showModalView.content}
                        />
                    }
                />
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
                                <ConfigurationManager
                                    visible={configDialogVisible}
                                    setVisible={setConfigDialogVisible}
                                />
                                <Button
                                    iconAlt="Add config"
                                    iconName="add-plus"
                                    variant="inline-link"
                                    onClick={() => setConfigDialogVisible(true)}
                                >
                                    {t("CHATBOT.CONFIGURATION.NEW_BUTTON")}
                                </Button>
                                <Button
                                    iconAlt="Refresh list"
                                    iconName="refresh"
                                    variant="inline-link"
                                    onClick={() => listConfigurations()}
                                >
                                    {t("CHATBOT.CONFIGURATION.REFRESH_BUTTON")}
                                </Button>
                                <Button
                                    iconAlt="View config"
                                    iconName="view-full"
                                    variant="inline-link"
                                    disabled={selectedItems.length != 1}
                                    onClick={() => {
                                        if (selectedItems.length > 0)
                                            setShowModalView({
                                                visible: true,
                                                content: selectedItems[0].value,
                                                title: `${selectedItems[0].id}-${
                                                    selectedItems[0].isCustom ? "Custom" : "Default"
                                                }`,
                                            });
                                    }}
                                >
                                    {t("CHATBOT.CONFIGURATION.VIEW_BUTTON")}
                                </Button>
                                <Button
                                    disabled={
                                        selectedItems.length == 0 ||
                                        selectedItems.some((item) => !item.isCustom)
                                    }
                                    disabledReason="Default configurations cannot be deleted."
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
                                                  selectedType === "custom" ? "Custom" : "Default",
                                              value: selectedType,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    setSelectedType(detail.selectedOption?.value || null)
                                }
                                options={[
                                    { label: "All", value: "" },
                                    { label: "Custom", value: "custom" },
                                    { label: "Default", value: "default" },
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
                                                  selectedMode === "agent-true"
                                                      ? "Agent"
                                                      : "Knowledge base",
                                              value: selectedMode,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    setSelectedMode(detail.selectedOption?.value || null)
                                }
                                options={[
                                    { label: "All", value: "" },
                                    { label: "Agent", value: "agent-true" },
                                    { label: "Knowledge base", value: "agent-false" },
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
                            cell: (e: Configuration) => e.id,
                            isRowHeader: true,
                        },
                        {
                            id: "type",
                            header: "Type",
                            sortingField: "isCustom",
                            cell: (e: Configuration) => (e.isCustom ? "Custom" : "Default"),
                            isRowHeader: true,
                        },
                        {
                            id: "mode",
                            header: "Mode",
                            sortingField: "agentMode",
                            cell: (e: Configuration) => (e.agentMode ? "Agent" : "Knowledge base"),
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
                                                setShowModalView({
                                                    visible: true,
                                                    title: `${e.id}-${
                                                        e.isCustom ? "Custom" : "Default"
                                                    }`,
                                                    content: e.value,
                                                });
                                                break;
                                            case "copy":
                                                navigator.clipboard
                                                    .writeText(e.value)
                                                    .then(() => {
                                                        // Optional: Add success notification here
                                                        console.log(
                                                            "Configuration copied to clipboard"
                                                        );
                                                    })
                                                    .catch((err) => {
                                                        // Optional: Add error handling here
                                                        console.error(
                                                            "Failed to copy configuration:",
                                                            err
                                                        );
                                                    });
                                                break;
                                        }
                                    }}
                                />
                            ),
                        },
                    ] as TableProps.ColumnDefinition<Configuration>[]
                }
            />
        </>
    );
}
