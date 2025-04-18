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
    Modal,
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
import { KbConfig } from "../admin/configure/types";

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

    const [creationModeVisible, setCreationModeVisible] = useState<boolean>(false);
    const [selectedItems, setSelectedItems] = useState<KnowledgeBase[]>([]);

    const resetConfigDialogValue: KbConfig = {
        visible: false,
        id: "",
        value: "",
    };
    const [configDialog, setConfigDialog] = useState<KbConfig>(resetConfigDialogValue);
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
                        action={<Button onClick={() => setCreationModeVisible(true)}></Button>}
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

    const createModal = (
        <Modal
            visible={creationModeVisible}
            header="TODO create a KB"
            closeAriaLabel="Close modal"
            footer={
                <Box float="right">
                    <Button variant="link" onClick={() => setCreationModeVisible(false)}>
                        Cancel
                    </Button>
                </Box>
            }
        >
            This is a placeholder
        </Modal>
    );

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
                            <SpaceBetween direction="horizontal" size="m" alignItems="center">
                                <KbConfigurationManager
                                    configDialog={configDialog}
                                    setConfigDialog={setConfigDialog}
                                />
                                <Button
                                    iconAlt="Add config"
                                    iconName="add-plus"
                                    variant="inline-link"
                                    onClick={() =>
                                        setConfigDialog({
                                            ...resetConfigDialogValue,
                                            visible: true,
                                        })
                                    }
                                >
                                    {"New"}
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
            {createModal}
        </Container>
    );
}
