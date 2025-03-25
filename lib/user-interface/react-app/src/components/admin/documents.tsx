// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
import { useCallback, useContext, useEffect, useState } from "react";
import { Select, Container, FormField, Table, Button } from "@cloudscape-design/components";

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

    useEffect(() => {
        // todo
    }, []);

    return (
        <Container header="Document Manager">
            <div className={styles.document_container}>
                <FormField label="Knowledge Base">
                    <Select
                        data-locator="select-knowledge-base"
                        placeholder="Select a Knowledge Base"
                        filteringType="auto"
                        selectedOption={{
                            value: JSON.stringify(selectedKB) || "",
                            label: selectedKB?.name || "",
                        }}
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
                        selectedOption={{
                            value: JSON.stringify(selectedDS) || "",
                            label: selectedDS?.name || "",
                        }}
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
                    items={documents}
                    loading={tableLoading}
                    loadingText="Loading documents..."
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
                        },
                        { id: "type", header: "Type", cell: (item) => item.documentType },
                    ]}
                    data-locator="documents-table"
                />
            )}
        </Container>
    );
}
