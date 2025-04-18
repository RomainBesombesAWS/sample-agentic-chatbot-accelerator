// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
import { useCallback, useContext, useEffect, useState } from "react";
import {
    Table,
    Button,
    CollectionPreferences,
    Pagination,
    Box,
    TextFilter,
    Container,
    Header,
    SpaceBetween,
    Modal,
    Select,
    Flashbar,
} from "@cloudscape-design/components";
import { useCollection } from "@cloudscape-design/collection-hooks";

import { generateClient } from "aws-amplify/api";

import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";

import { KnowledgeBase, S3DataSource } from "../../API";
import {
    listKnowledgeBases as listKnowledgeBasesQuery,
    listDataSources as listDataSourcesQuery,
} from "../../graphql/queries";
import { deleteDataSource as deleteDataSourceMut } from "../../graphql/mutations";
import { StorageHelper } from "../../common/helpers/storage-helper";

import { KbConfigurationManager } from "../admin/configure/kb-config";
import { DataSourceConfigurationManager } from "../admin/configure/data-source-config";
import { DataSourceConfig, KbConfig } from "../admin/configure/types";
import { OperationStatus } from "./configure/types";

export interface KBManagerProps {
    readonly toolsOpen: boolean;
}

export default function KBManager(props: KBManagerProps) {
    const appContext = useContext(AppContext);

    // ---------------------------------------------------------------------------------- //
    //                      Component states
    // ---------------------------------------------------------------------------------- //
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [tableLoadingText, setTableLoadingText] = useState<string>("");
    const [preferences, setPreferences] = useState({ pageSize: 20 });

    const [selectedItems, setSelectedItems] = useState<KnowledgeBase[]>([]);

    const resetKbConfigDialogValue: KbConfig = {
        visible: false,
        id: "",
        value: "",
    };
    const resetDsConfigDialogValue: DataSourceConfig = {
        ...resetKbConfigDialogValue,
        kbId: "",
    };
    const [kbConfigDialog, setKbConfigDialog] = useState<KbConfig>(resetKbConfigDialogValue);
    const [dsConfigDialog, setDsConfigDialog] =
        useState<DataSourceConfig>(resetDsConfigDialogValue);

    const [isDsRemoverVisible, setIsDsRemoverVisible] = useState<boolean>(false);
    const [dataSources, setDataSources] = useState<S3DataSource[]>([]);
    const [selectedDS, setSelectedDS] = useState<S3DataSource | null>(null);
    const [isLoadingDS, setIsLoadingDS] = useState<boolean>(false);
    const [delStatus, setDelStatus] = useState<OperationStatus | undefined>(undefined);

    // ---------------------------------------------------------------------------------- //

    const apiClient = generateClient();

    // ---------------------------------------------------------------------------------- //
    //                      Callback to load list of knowledge bases
    // ---------------------------------------------------------------------------------- //
    const fetchKnowledgeBases = useCallback(async () => {
        if (!appContext) return;

        try {
            setIsLoading(true);
            setTableLoadingText("Loading Knowledge Bases...");
            const result = await apiClient.graphql({ query: listKnowledgeBasesQuery });
            setKnowledgeBases(result.data!.listKnowledgeBases);
            setIsLoading(false);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        }
    }, [appContext]);

    useEffect(() => {
        fetchKnowledgeBases();
    }, [props.toolsOpen]);

    useEffect(() => {
        if (kbConfigDialog.visible || dsConfigDialog.visible) return;
        if (!appContext) return;

        (async () => {
            setIsLoading(true);
            await fetchKnowledgeBases();
            setIsLoading(false);
        })();
    }, [kbConfigDialog.visible, dsConfigDialog.visible]);

    useEffect(() => {
        if (!appContext || selectedItems.length !== 1) return;

        setDsConfigDialog({
            ...dsConfigDialog,
            kbId: selectedItems[0].id,
        });
    }, [selectedItems]);
    // ---------------------------------------------------------------------------------- //

    // ---------------------------------------------------------------------------------- //
    //                          Required for removal of data sources
    // ---------------------------------------------------------------------------------- //
    const fetchDataSources = useCallback(async () => {
        if (!appContext || !dsConfigDialog.kbId) return;

        try {
            setIsLoadingDS(true);
            const result = await apiClient.graphql({
                query: listDataSourcesQuery,
                variables: {
                    kbId: dsConfigDialog.kbId,
                },
            });
            setDataSources(result.data!.listDataSources);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        } finally {
            setIsLoadingDS(false);
        }
    }, [appContext, dsConfigDialog.kbId]);

    useEffect(() => {
        fetchDataSources();
    }, [dsConfigDialog.kbId, fetchDataSources, isDsRemoverVisible]);

    const deleteSelectedDataSource = async () => {
        if (!appContext || !dsConfigDialog.kbId || selectedDS === null) return;

        try {
            setDelStatus("in-progress");
            apiClient.graphql({
                query: deleteDataSourceMut,
                variables: {
                    kbId: dsConfigDialog.kbId,
                    dataSourceId: selectedDS.id,
                },
            });
            setDelStatus("success");
            setTimeout(() => {
                setDelStatus("success");
                setSelectedDS(null);
                setIsDsRemoverVisible(false);
                setDelStatus(undefined);
            }, 1000);
        } catch (error) {
            console.error("Failed to delete DS");
            setDelStatus("failed");
            setSelectedDS(null);
        }
    };

    const resetDsDeletionState = () => {
        setIsDsRemoverVisible(false);
        setSelectedDS(null);
        setIsLoadingDS(false);
        setDelStatus(undefined);
    };

    const deleteDsModal = (
        <Modal
            onDismiss={() => resetDsDeletionState()}
            visible={isDsRemoverVisible}
            footer={
                <Box float="right">
                    <SpaceBetween direction="horizontal" size="xs">
                        {" "}
                        <Button variant="link" onClick={() => resetDsDeletionState()}>
                            {"Cancel"}
                        </Button>
                        <Button variant="primary" onClick={deleteSelectedDataSource}>
                            {"OK"}
                        </Button>
                    </SpaceBetween>{" "}
                </Box>
            }
            header={`Select the data source that you want to remove`}
        >
            <SpaceBetween direction="vertical" size="m">
                <Select
                    data-locator="select-data-source"
                    placeholder="Select a Data Source"
                    loadingText="Loading Data Sources"
                    statusType={isLoadingDS ? "loading" : undefined}
                    filteringType="auto"
                    selectedOption={
                        selectedDS
                            ? { value: JSON.stringify(selectedDS), label: selectedDS.name }
                            : null
                    }
                    onChange={({ detail }) => {
                        if (!detail.selectedOption.value) return;
                        setSelectedDS(JSON.parse(detail.selectedOption.value) as S3DataSource);
                    }}
                    options={dataSources.map((ds) => ({
                        value: JSON.stringify(ds),
                        label: ds.name,
                    }))}
                ></Select>

                {delStatus && (
                    <Flashbar
                        items={[
                            {
                                type: delStatus === "failed" ? "error" : "success",
                                content:
                                    delStatus === "failed"
                                        ? "Failed to remove the data source"
                                        : delStatus === "in-progress"
                                        ? `Removing the data source...`
                                        : "Successful",
                                loading: status === "in-progress",
                                id: `message-ds-${delStatus}`,
                            },
                        ]}
                    />
                )}
            </SpaceBetween>{" "}
        </Modal>
    );

    // ---------------------------------------------------------------------------------- //

    // ---------------------------------------------------------------------------------- //
    //                          Table fancy stuff
    // ---------------------------------------------------------------------------------- //
    const EmptyState = ({
        title,
        subtitle,
        action,
    }: {
        title: string;
        subtitle?: string;
        action: React.ReactNode;
    }) => {
        return (
            <Box textAlign="center" color="inherit">
                <Box variant="strong" textAlign="center" color="inherit">
                    {title}
                </Box>
                <Box variant="p" padding={{ bottom: "s" }} color="inherit">
                    {subtitle}
                </Box>
                {action}
            </Box>
        );
    };

    const { items, actions, collectionProps, filterProps, filteredItemsCount, paginationProps } =
        useCollection(knowledgeBases, {
            pagination: { pageSize: preferences.pageSize },
            selection: {},
            sorting: {
                defaultState: {
                    sortingColumn: {
                        sortingField: "name",
                    },
                    isDescending: false,
                },
            },
            filtering: {
                empty: (
                    <EmptyState
                        title={`No knowledge bases found`}
                        action={
                            <Button
                                onClick={() =>
                                    setKbConfigDialog({
                                        ...resetKbConfigDialogValue,
                                        visible: true,
                                    })
                                }
                            ></Button>
                        }
                    />
                ),
                noMatch: (
                    <EmptyState
                        title="No matches"
                        action={
                            <Button onClick={() => actions.setFiltering("")}>Clear filter</Button>
                        }
                    />
                ),
            },
        });
    // ---------------------------------------------------------------------------------- //

    return (
        <Container>
            <Table
                {...collectionProps}
                items={items}
                onSelectionChange={({ detail }) => {
                    setSelectedItems(detail.selectedItems);
                }}
                selectedItems={selectedItems}
                selectionType="multi"
                trackBy="name"
                loading={isLoading}
                loadingText={tableLoadingText}
                stickyHeader={true}
                resizableColumns
                pagination={<Pagination {...paginationProps} />}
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
                        description="List of knowledge bases"
                        variant="awsui-h1-sticky"
                        actions={
                            <SpaceBetween direction="horizontal" size="l" alignItems="center">
                                <KbConfigurationManager
                                    configDialog={kbConfigDialog}
                                    setConfigDialog={setKbConfigDialog}
                                />
                                <DataSourceConfigurationManager
                                    configDialog={dsConfigDialog}
                                    setConfigDialog={setDsConfigDialog}
                                />
                                <Button
                                    iconAlt="add-kb"
                                    iconName="add-plus"
                                    variant="inline-link"
                                    onClick={() =>
                                        setKbConfigDialog({
                                            ...resetKbConfigDialogValue,
                                            visible: true,
                                        })
                                    }
                                >
                                    {"New Knowledge Base"}
                                </Button>
                                <Button
                                    iconAlt="refresh-list"
                                    iconName="refresh"
                                    variant="inline-link"
                                    onClick={() => fetchKnowledgeBases()}
                                >
                                    {"Refresh"}
                                </Button>
                                <Button
                                    disabled={selectedItems.length !== 1}
                                    iconAlt="describe-kb"
                                    iconName="zoom-in"
                                    variant="inline-link"
                                    onClick={() => fetchKnowledgeBases()} // TODO update
                                >
                                    {"Describe"}
                                </Button>
                                <Button
                                    disabled={
                                        selectedItems.length !== 1 ||
                                        selectedItems.some(
                                            (item) => item.owner.toLowerCase() === "admin"
                                        )
                                    }
                                    iconAlt="add-ds"
                                    iconName="upload"
                                    variant="inline-link"
                                    onClick={() =>
                                        setDsConfigDialog({
                                            ...resetDsConfigDialogValue,
                                            visible: true,
                                            kbId: selectedItems[0].id,
                                        })
                                    }
                                >
                                    {"Add data source"}
                                </Button>
                                <Button
                                    disabled={
                                        selectedItems.length !== 1 ||
                                        selectedItems.some(
                                            (item) => item.owner.toLowerCase() === "admin"
                                        )
                                    }
                                    iconAlt="rm-ds"
                                    iconName="undo"
                                    variant="inline-link"
                                    onClick={() => setIsDsRemoverVisible(true)}
                                >
                                    {"Remove data source"}
                                </Button>
                                <Button
                                    disabled={
                                        selectedItems.length == 0 ||
                                        selectedItems.some(
                                            (item) => item.owner.toLowerCase() === "admin"
                                        )
                                    }
                                    iconAlt="rm-kb"
                                    iconName="remove"
                                    variant="inline-link"
                                    onClick={() => fetchKnowledgeBases()} // TODO update this
                                >
                                    {"Remove knowledge base"}
                                </Button>
                            </SpaceBetween>
                        }
                    ></Header>
                }
                filter={
                    <TextFilter
                        {...filterProps}
                        countText={`${filteredItemsCount} matches`}
                        filteringAriaLabel="Filter instances"
                    />
                }
                columnDefinitions={[
                    {
                        id: "name",
                        header: "Name",
                        cell: (item) => item.name,
                        isRowHeader: true,
                    },
                    {
                        id: "id",
                        header: "Id",
                        cell: (item) => item.id,
                        isRowHeader: true,
                    },
                    {
                        id: "description",
                        header: "Description",
                        cell: (item) => item.description,
                        isRowHeader: true,
                    },
                    {
                        id: "owner",
                        header: "Owner",
                        cell: (item) =>
                            item.owner === "Admin"
                                ? "admin"
                                : item.owner === StorageHelper.getUserId()
                                ? StorageHelper.getUserName()
                                : "Someone else",
                        isRowHeader: true,
                    },
                ]}
            />
            {deleteDsModal}
        </Container>
    );
}
