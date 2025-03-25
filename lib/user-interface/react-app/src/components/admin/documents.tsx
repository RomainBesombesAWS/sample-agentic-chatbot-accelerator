// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
import { useCallback, useContext, useEffect, useState } from "react";
import {
    Select,
    Container,
    FormField,
    Table,
    Button,
    CollectionPreferences,
    Pagination,
    Header,
    SpaceBetween,
    Box,
    TextFilter,
} from "@cloudscape-design/components";
import { useCollection } from "@cloudscape-design/collection-hooks";

import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";

import { generateClient } from "aws-amplify/api";
import { KnowledgeBase, S3DataSource, S3Document } from "../../API";
import {
    listKnowledgeBases as listKnowledgeBasesQuery,
    listDataSources as listDataSourcesQuery,
    listDocuments as listDocumentsQuery,
    getPresignedUrl as getPresignedUrlQuery,
} from "../../graphql/queries";

import styles from "../../styles/admin.module.scss";

export interface DocumentManagerProps {
    readonly toolsOpen: boolean;
}

export default function DocumentManager(props: DocumentManagerProps) {
    const appContext = useContext(AppContext);
    // state saves options for knowledge bases - to set with query
    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [selectedKB, setSelectedKB] = useState<KnowledgeBase | null>(null);
    // state saves options for data sources- to set with query
    const [dataSources, setDataSources] = useState<S3DataSource[]>([]);
    const [selectedDS, setSelectedDS] = useState<S3DataSource | null>(null);
    // state for loading tables
    const [tableLoading, setTableLoading] = useState<boolean>(false);
    // state for documents
    const [documents, setDocuments] = useState<S3Document[]>([]);
    const [selectedItems, setSelectedItems] = useState<S3Document[]>([]);
    const [preferences, setPreferences] = useState({ pageSize: 20 });

    const apiClient = generateClient();

    const fetchKnowledgeBases = useCallback(async () => {
        if (!appContext) return;

        try {
            const result = await apiClient.graphql({ query: listKnowledgeBasesQuery });
            setKnowledgeBases(result.data!.listKnowledgeBases);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        }
    }, [appContext]);

    const fetchDataSources = useCallback(async () => {
        if (!appContext || !selectedKB) return;

        try {
            const result = await apiClient.graphql({
                query: listDataSourcesQuery,
                variables: {
                    kbId: selectedKB.id,
                },
            });
            setDataSources(result.data!.listDataSources);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        }
    }, [appContext, selectedKB]);

    useEffect(() => {
        fetchKnowledgeBases();
    }, [props.toolsOpen]);

    useEffect(() => {
        fetchDataSources();
    }, [selectedKB]);

    const listDocuments = useCallback(async () => {
        if (!appContext || !selectedKB || !selectedDS) return;

        try {
            const result = await apiClient.graphql({
                query: listDocumentsQuery,
                variables: {
                    prefixes: selectedDS.prefixes,
                },
            });
            setDocuments(result.data.listDocuments);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        }
    }, [appContext, selectedKB, selectedDS]);

    useEffect(() => {
        if (!appContext || !selectedKB || !selectedDS) return;

        (async () => {
            setTableLoading(true);
            await listDocuments();
            setTableLoading(false);
        })();
    }, [selectedKB, selectedDS]);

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
    }; //
    const { items, actions, collectionProps, filterProps, filteredItemsCount, paginationProps } =
        useCollection(documents, {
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
                    <EmptyState title="No instances" action={<Button>Create instance</Button>} />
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

    return (
        <Container header="Document Manager">
            <div className={styles.document_container}>
                <FormField label="Knowledge Base">
                    <Select
                        data-locator="select-knowledge-base"
                        placeholder="Select a Knowledge Base"
                        filteringType="auto"
                        selectedOption={
                            selectedKB
                                ? {
                                      value: JSON.stringify(selectedKB),
                                      label: selectedKB.name,
                                  }
                                : null
                        }
                        onChange={({ detail }) => {
                            if (!detail.selectedOption.value) return;
                            setSelectedKB(JSON.parse(detail.selectedOption.value) as KnowledgeBase);
                            setSelectedDS(null);
                        }}
                        options={knowledgeBases.map((kb) => ({
                            value: JSON.stringify(kb),
                            label: kb.name,
                        }))}
                    />
                </FormField>
                <FormField label="Data Sources">
                    <Select
                        data-locator="select-data-sources"
                        placeholder="Select a Data Source"
                        filteringType="auto"
                        disabled={!selectedKB}
                        selectedOption={
                            selectedDS
                                ? {
                                      value: JSON.stringify(selectedDS),
                                      label: selectedDS.name,
                                  }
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
                    />
                </FormField>
            </div>
            {selectedKB && selectedDS && (
                <Table
                    {...collectionProps}
                    items={items}
                    onSelectionChange={({ detail }) => {
                        setSelectedItems(detail.selectedItems);
                    }}
                    selectedItems={selectedItems}
                    selectionType="multi"
                    trackBy="name"
                    loading={tableLoading}
                    loadingText="Loading documents..."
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
                            description="Documents"
                            variant="awsui-h1-sticky"
                            actions={
                                <SpaceBetween direction="horizontal" size="m" alignItems="center">
                                    <Button
                                        iconAlt="Add"
                                        iconName="add-plus"
                                        variant="inline-link"
                                        onClick={() => console.log("Upload TODO")}
                                    >
                                        {"Upload documents"}
                                    </Button>
                                    <Button
                                        iconAlt="Refresh"
                                        iconName="refresh"
                                        variant="inline-link"
                                        onClick={() => listDocuments()}
                                    >
                                        {"Refresh"}
                                    </Button>
                                    <Button
                                        disabled={selectedItems.length == 0}
                                        iconAlt="Delete"
                                        iconName="delete-marker"
                                        variant="inline-link"
                                        onClick={() => console.log("Delete TODO")}
                                    >
                                        {"Delete"}
                                    </Button>
                                </SpaceBetween>
                            }
                        >
                            {"Data source content"}
                        </Header>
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
                            cell: (item) => (
                                <Button
                                    variant="link"
                                    loading={false}
                                    iconAlign="left"
                                    onClick={async (event) => {
                                        event.preventDefault();
                                        try {
                                            const response = await apiClient.graphql({
                                                query: getPresignedUrlQuery,
                                                variables: {
                                                    s3Uri: item.uri,
                                                },
                                            });
                                            window.open(response.data.getPresignedUrl!, "_blank");
                                        } catch (error) {
                                            console.error("Error generating presigned URL:", error);
                                        }
                                    }}
                                >
                                    {item.name}
                                </Button>
                            ),
                            sortingField: "name",
                            isRowHeader: true,
                        },
                        {
                            id: "type",
                            header: "Type",
                            cell: (item) => item.documentType,
                            isRowHeader: true,
                        },
                    ]}
                    data-locator="documents-table"
                />
            )}
        </Container>
    );
}
