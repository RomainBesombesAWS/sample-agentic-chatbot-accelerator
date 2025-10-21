// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------

import { useCollection } from "@cloudscape-design/collection-hooks";
import {
    Box,
    Button,
    CollectionPreferences,
    Container,
    Header,
    Pagination,
    SpaceBetween,
    Table,
    TextFilter,
} from "@cloudscape-design/components";
import { useCallback, useContext, useEffect, useState } from "react";

import { generateClient } from "aws-amplify/api";
import { RuntimeSummary } from "../../API";
import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";
import {
    createAgentCoreRuntime as createAgentCoreRuntimeMut,
    tagAgentCoreRuntime as tagAgentCoreRuntimeMut,
} from "../../graphql/mutations";
import {
    getDefaultRuntimeConfiguration as getDefaultRuntimeConfigurationQuery,
    listAgentVersions as listAgentVersionsQuery,
    listRuntimeAgents as listRuntimeAgentsQuery,
} from "../../graphql/queries";
import AgentCoreRuntimeCreatorWizard from "../wizard/agent-core-runtime-wizard";
import { AgentCoreRuntimeConfiguration } from "../wizard/types";
import TagVersionModal from "./configure/tag-version-modal";

export interface AgentManagerProps {
    readonly toolsOpen: boolean;
}

export default function AgentCoreEndpointManager(props: AgentManagerProps) {
    const appContext = useContext(AppContext);

    // States
    const [agents, setAgents] = useState<RuntimeSummary[]>([]);
    const [selectedItems, setSelectedItems] = useState<RuntimeSummary[]>([]);
    const [preferences, setPreferences] = useState({ pageSize: 20 });
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [showCreateWizard, setShowCreateWizard] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [initialConfigForNewVersion, setInitialConfigForNewVersion] =
        useState<AgentCoreRuntimeConfiguration | null>(null);
    const [showTagModal, setShowTagModal] = useState(false);
    const [availableVersions, setAvailableVersions] = useState<string[]>([]);
    const [isTagging, setIsTagging] = useState(false);

    // functions
    const apiClient = generateClient();

    const fetchAgents = useCallback(async () => {
        if (!appContext) return;

        try {
            setIsLoading(true);
            const result = await apiClient.graphql({ query: listRuntimeAgentsQuery });
            setAgents(result.data.listRuntimeAgents || []);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        } finally {
            setIsLoading(false);
        }
    }, [appContext, apiClient]);

    useEffect(() => {
        fetchAgents();
    }, [props.toolsOpen]);

    const handleCreateAgent = async (config: AgentCoreRuntimeConfiguration) => {
        setIsCreating(true);
        try {
            const { agentName, ...configValues } = config;
            await apiClient.graphql({
                query: createAgentCoreRuntimeMut,
                variables: {
                    agentName: config.agentName,
                    configValue: JSON.stringify(configValues),
                },
            });

            setShowCreateWizard(false);
            await fetchAgents(); // Refresh the list
        } catch (error) {
            console.error("Failed to create agent:", error);
        } finally {
            setIsCreating(false);
        }
    };

    const handleCreateNewVersion = async () => {
        if (selectedItems.length === 1) {
            const agent = selectedItems[0];

            const result = await apiClient.graphql({
                query: getDefaultRuntimeConfigurationQuery,
                variables: { agentName: agent.agentName },
            });
            const config = JSON.parse(
                result.data.getDefaultRuntimeConfiguration,
            ) as AgentCoreRuntimeConfiguration;
            config.agentName = agent.agentName;

            setInitialConfigForNewVersion(config);
            setShowCreateWizard(true);
        }
    };

    const handleTagVersion = async () => {
        if (selectedItems.length === 1) {
            const agent = selectedItems[0];
            try {
                const result = await apiClient.graphql({
                    query: listAgentVersionsQuery,
                    variables: { agentRuntimeId: agent.agentRuntimeId },
                });
                setAvailableVersions(
                    (result.data.listAgentVersions || []).filter((v): v is string => v !== null),
                );
                setShowTagModal(true);
            } catch (error) {
                console.error("Failed to fetch agent versions:", error);
            }
        }
    };

    const handleTagSubmit = async (data: {
        version: string;
        tagName: string;
        description?: string;
    }) => {
        if (selectedItems.length === 1) {
            const agent = selectedItems[0];
            setIsTagging(true);
            try {
                await apiClient.graphql({
                    query: tagAgentCoreRuntimeMut,
                    variables: {
                        agentName: agent.agentName,
                        agentRuntimeId: agent.agentRuntimeId,
                        currentQualifierToVersion: agent.qualifierToVersion,
                        agentVersion: data.version,
                        qualifier: data.tagName,
                        description: data.description,
                    },
                });
                setShowTagModal(false);
                await fetchAgents(); // Refresh the list
            } catch (error) {
                console.error("Failed to tag version:", error);
            } finally {
                setIsTagging(false);
            }
        }
    };

    // Table properties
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
        useCollection(agents, {
            pagination: { pageSize: preferences.pageSize },
            selection: {},
            sorting: {
                defaultState: {
                    sortingColumn: {
                        sortingField: "agentName",
                    },
                    isDescending: false,
                },
            },
            filtering: {
                empty: (
                    <EmptyState
                        title="No agents found"
                        action={
                            <Button onClick={() => setShowCreateWizard(true)}>Create Agent</Button>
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

    return (
        <>
            <Container header="AgentCore Runtime Manager">
                <Table
                    {...collectionProps}
                    items={items}
                    onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
                    selectedItems={selectedItems}
                    selectionType="multi"
                    trackBy="agentRuntimeId"
                    loading={isLoading}
                    loadingText="Loading agents..."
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
                            description="List of AgentCore Runtime agents"
                            variant="awsui-h1-sticky"
                            actions={
                                <SpaceBetween direction="horizontal" size="l" alignItems="center">
                                    <Button
                                        iconName="add-plus"
                                        variant="inline-link"
                                        onClick={() => setShowCreateWizard(true)}
                                    >
                                        New Agent
                                    </Button>
                                    <Button
                                        iconName="refresh"
                                        variant="inline-link"
                                        onClick={fetchAgents}
                                    >
                                        Refresh
                                    </Button>
                                    <Button
                                        disabled={selectedItems.length !== 1}
                                        iconName="copy"
                                        variant="inline-link"
                                        onClick={handleCreateNewVersion}
                                    >
                                        New version
                                    </Button>
                                    <Button
                                        disabled={selectedItems.length !== 1}
                                        iconName="flag"
                                        variant="inline-link"
                                        onClick={handleTagVersion}
                                    >
                                        Tag version
                                    </Button>
                                </SpaceBetween>
                            }
                        />
                    }
                    filter={
                        <TextFilter
                            {...filterProps}
                            countText={`${filteredItemsCount} matches`}
                            filteringAriaLabel="Filter agents"
                        />
                    }
                    columnDefinitions={[
                        {
                            id: "agentName",
                            header: "Agent Name",
                            cell: (item) => item.agentName,
                            isRowHeader: true,
                            sortingField: "agentName",
                        },
                        {
                            id: "agentRuntimeId",
                            header: "Runtime ID",
                            cell: (item) => item.agentRuntimeId,
                            sortingField: "agentRuntimeId",
                        },
                        {
                            id: "numberOfVersion",
                            header: "Number of Versions",
                            cell: (item) => item.numberOfVersion,
                            sortingField: "numberOfVersion",
                        },
                        {
                            id: "qualifierToVersion",
                            header: "Qualifier to Version",
                            cell: (item) => (
                                <div style={{ whiteSpace: "pre-line" }}>
                                    {Object.entries(JSON.parse(item.qualifierToVersion))
                                        .map(([key, value]) => `${key}: ${value}`)
                                        .join("\n")}
                                </div>
                            ),

                            sortingField: "qualifierToVersion",
                        },
                    ]}
                />
            </Container>
            {showCreateWizard && (
                <AgentCoreRuntimeCreatorWizard
                    onSubmit={handleCreateAgent}
                    onCancel={() => setShowCreateWizard(false)}
                    isCreating={isCreating}
                    initialData={initialConfigForNewVersion || undefined}
                />
            )}
            {showTagModal && selectedItems.length === 1 && (
                <TagVersionModal
                    visible={showTagModal}
                    onDismiss={() => setShowTagModal(false)}
                    onSubmit={handleTagSubmit}
                    agentName={selectedItems[0].agentName}
                    availableVersions={availableVersions}
                    isLoading={isTagging}
                />
            )}
        </>
    );
}
