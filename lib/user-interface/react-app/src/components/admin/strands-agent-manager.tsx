// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
import { useCollection } from "@cloudscape-design/collection-hooks";
import {
    Badge,
    Box,
    Button,
    CollectionPreferences,
    Container,
    Header,
    Modal,
    Pagination,
    Select,
    SpaceBetween,
    Table,
    TextFilter,
} from "@cloudscape-design/components";
import { useCallback, useContext, useEffect, useState } from "react";

import { generateClient } from "aws-amplify/api";
import { StrandsAgent } from "../../API";
import { AppContext } from "../../common/app-context";
import { Utils } from "../../common/utils";
import { createStrandsAgentConfig as createStrandsAgentConfigMut } from "../../graphql/mutations";
import {
    getStrandsAgentConfig as getStrandsAgentConfigQuery,
    listStrandAgentVersion as listStrandAgentVersionQuery,
    listStrandsAgents as listStrandsAgentsQuery,
} from "../../graphql/queries";
import MarkdownContent from "../chatbot/side-view/markdown-content";
import StrandsAgentCreatorWizard from "../wizard/strands-agent-creator-wizard";
import { AwsStrandsAgentConfiguration } from "../wizard/types";

export interface AgentManagerProps {
    readonly toolsOpen: boolean;
}

export default function StrandsAgentManager(props: AgentManagerProps) {
    const appContext = useContext(AppContext);

    // States
    const [agents, setAgents] = useState<StrandsAgent[]>([]);
    const [selectedItems, setSelectedItems] = useState<StrandsAgent[]>([]);
    const [preferences, setPreferences] = useState({ pageSize: 20 });
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [showViewModal, setShowViewModal] = useState(false);
    const [selectedAgent, setSelectedAgent] = useState<StrandsAgent | null>(null);
    const [versions, setVersions] = useState<number[]>([]);
    const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
    const [agentConfig, setAgentConfig] = useState<string>("");
    const [isLoadingConfig, setIsLoadingConfig] = useState(false);
    const [showCreateWizard, setShowCreateWizard] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [initialConfigForNewVersion, setInitialConfigForNewVersion] =
        useState<AwsStrandsAgentConfiguration | null>(null);

    // functions
    const apiClient = generateClient();

    const fetchAgents = useCallback(async () => {
        if (!appContext) return;

        try {
            setIsLoading(true);
            const result = await apiClient.graphql({ query: listStrandsAgentsQuery });
            setAgents(result.data.listStrandsAgents);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        } finally {
            setIsLoading(false);
        }
    }, [appContext, apiClient]);

    useEffect(() => {
        fetchAgents();
    }, [props.toolsOpen]);

    const fetchVersions = async (agentName: string) => {
        try {
            const result = await apiClient.graphql({
                query: listStrandAgentVersionQuery,
                variables: { agentName },
            });
            setVersions(result.data.listStrandAgentVersion);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        }
    };

    const fetchAgentConfig = async (agentName: string, agentVersion: number) => {
        try {
            setIsLoadingConfig(true);
            const result = await apiClient.graphql({
                query: getStrandsAgentConfigQuery,
                variables: { agentName, agentVersion },
            });
            const formatted = JSON.stringify(
                JSON.parse(result.data.getStrandsAgentConfig),
                null,
                2,
            );
            setAgentConfig(formatted);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
        } finally {
            setIsLoadingConfig(false);
        }
    };

    const handleViewAgent = async () => {
        if (selectedItems.length === 1) {
            const agent = selectedItems[0];
            setSelectedAgent(agent);
            setShowViewModal(true);
            await fetchVersions(agent.agentName);
            setSelectedVersion(agent.latestVersion);
            await fetchAgentConfig(agent.agentName, agent.latestVersion);
        }
    };

    const handleVersionChange = async (version: string | undefined) => {
        if (!version) return;
        const versionNumber = parseInt(version);
        setSelectedVersion(versionNumber);
        if (selectedAgent) {
            await fetchAgentConfig(selectedAgent.agentName, versionNumber);
        }
    };

    const handleCreateAgent = async (config: AwsStrandsAgentConfiguration) => {
        try {
            const { agentName, ...configValues } = config;
            await apiClient.graphql({
                query: createStrandsAgentConfigMut,
                variables: {
                    agentName: config.agentName,
                    configValue: JSON.stringify(configValues),
                },
            });

            setShowCreateWizard(false);
            setInitialConfigForNewVersion(null);
            await fetchAgents(); // Refresh the list
        } catch (error) {
            console.error("Failed to create agent:", error);
            // You might want to show an error notification here
        }
    };

    const handleDeleteAgent = () => {
        setShowDeleteModal(true);
    };

    const handleCreateNewVersion = async () => {
        if (selectedItems.length === 1) {
            const agent = selectedItems[0];

            try {
                setIsLoadingConfig(true);
                // Directly use the latest version
                const result = await apiClient.graphql({
                    query: getStrandsAgentConfigQuery,
                    variables: {
                        agentName: agent.agentName,
                        agentVersion: agent.latestVersion,
                    },
                });

                const parsedConfig = JSON.parse(result.data.getStrandsAgentConfig);
                setInitialConfigForNewVersion({
                    ...parsedConfig,
                    agentName: agent.agentName,
                });
                setShowCreateWizard(true);
            } catch (error) {
                console.log(Utils.getErrorMessage(error));
            } finally {
                setIsLoadingConfig(false);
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
                    <EmptyState title="No agents found" action={<Button>Create Agent</Button>} />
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

    // Modals
    const viewAgentModal = (
        <Modal
            visible={showViewModal}
            onDismiss={() => setShowViewModal(false)}
            header={`Agent Configuration: ${selectedAgent?.agentName}`}
            size="large"
            footer={
                <Box float="right">
                    <Button onClick={() => setShowViewModal(false)}>Close</Button>
                </Box>
            }
        >
            <SpaceBetween size="m">
                <Select
                    selectedOption={
                        selectedVersion
                            ? {
                                  label: `Version ${selectedVersion}`,
                                  value: selectedVersion.toString(),
                              }
                            : null
                    }
                    onChange={({ detail }) => handleVersionChange(detail.selectedOption.value)}
                    options={versions.map((v) => ({ label: `Version ${v}`, value: v.toString() }))}
                    placeholder="Select version"
                />
                {isLoadingConfig ? (
                    <Box textAlign="center">Loading configuration...</Box>
                ) : (
                    <MarkdownContent content={`\`\`\`json\n${agentConfig}\n\`\`\``} />
                )}
            </SpaceBetween>
        </Modal>
    );

    // Todo - handle delete of the whole agent or specific version
    const deleteModal = (
        <Modal
            visible={showDeleteModal}
            onDismiss={() => setShowDeleteModal(false)}
            header="Delete Disabled"
            footer={
                <Box float="right">
                    <Button onClick={() => setShowDeleteModal(false)}>OK</Button>
                </Box>
            }
        >
            Delete is currently disabled.
        </Modal>
    );

    return (
        <>
            <Container header="Agent Manager">
                <Table
                    {...collectionProps}
                    items={items}
                    onSelectionChange={({ detail }) => setSelectedItems(detail.selectedItems)}
                    selectedItems={selectedItems}
                    selectionType="multi"
                    trackBy="agentName"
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
                            description="List of Strands agents"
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
                                        Create new agent version
                                    </Button>

                                    <Button
                                        disabled={selectedItems.length !== 1}
                                        iconName="view-full"
                                        variant="inline-link"
                                        onClick={handleViewAgent}
                                    >
                                        View
                                    </Button>
                                    <Button
                                        disabled={selectedItems.length === 0}
                                        iconName="remove"
                                        variant="inline-link"
                                        onClick={handleDeleteAgent}
                                    >
                                        Delete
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
                            id: "isPrivate",
                            header: "Visibility",
                            cell: (item) => (
                                <Badge color={item.isPrivate ? "red" : "green"}>
                                    {item.isPrivate ? "Private" : "Public"}
                                </Badge>
                            ),
                            sortingField: "isPrivate",
                        },
                        {
                            id: "numberOfVersions",
                            header: "Number of Versions",
                            cell: (item) => item.numberOfVersions,
                            sortingField: "numberOfVersions",
                        },
                        {
                            id: "latestVersion",
                            header: "Latest Version",
                            cell: (item) => item.latestVersion,
                            sortingField: "latestVersion",
                        },
                    ]}
                />
            </Container>
            {viewAgentModal}
            {deleteModal}
            {showCreateWizard && (
                <StrandsAgentCreatorWizard
                    onSubmit={handleCreateAgent}
                    onCancel={() => {
                        setShowCreateWizard(false);
                        setInitialConfigForNewVersion(null);
                    }}
                    initialData={initialConfigForNewVersion || undefined}
                />
            )}
        </>
    );
}
