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
} from "@cloudscape-design/components";
import { useCollection } from "@cloudscape-design/collection-hooks";

import { generateClient } from "aws-amplify/api";

import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";

import { KnowledgeBase } from "../../API";
import { listKnowledgeBases as listKnowledgeBasesQuery } from "../../graphql/queries";
import { StorageHelper } from "../../common/helpers/storage-helper";

import { KbConfigurationManager } from "../admin/configure/kb-config";
import { DataSourceConfigurationManager } from "../admin/configure/data-source-config";
import { DataSourceConfig, KbConfig } from "../admin/configure/types";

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
                                    } // TODO update this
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
                                    onClick={() => fetchKnowledgeBases()} // TODO update this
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
        </Container>
    );
}
