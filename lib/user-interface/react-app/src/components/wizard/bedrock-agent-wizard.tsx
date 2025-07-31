// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import {
    Alert,
    Box,
    Button,
    Checkbox,
    Container,
    FormField,
    Header,
    Input,
    Modal,
    Select,
    Slider,
    SpaceBetween,
    Wizard,
} from "@cloudscape-design/components";
import { BedrockAgent, BedrockAgentAlias, KnowledgeBase } from "../../API";
import {
    listAgentAliases as listAgentAliasesQuery,
    listAgentKnowledgeBases as listAgentKnowledgeBasesQuery,
    listBedrockAgents as listBedrockAgentsQuery,
} from "../../graphql/queries";

import { generateClient } from "aws-amplify/api";
import { useEffect, useState } from "react";
import { BedrockAgentConfigurationData } from "./types";

interface AgentConfigurationWizardProps {
    onSubmit: (config: BedrockAgentConfigurationData) => void;
    onCancel: () => void;
    initialData?: Partial<BedrockAgentConfigurationData>;
}

export default function BedrockAgentConfigurationWizard({
    onSubmit,
    onCancel,
    initialData,
}: AgentConfigurationWizardProps) {
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [config, setConfig] = useState<BedrockAgentConfigurationData>({
        agentId: initialData?.agentId || "",
        agentAliasId: initialData?.agentAliasId || "",
        knowledgeBaseConfigurations: initialData?.knowledgeBaseConfigurations || [
            {
                knowledgeBaseId: "",
                retrievalConfiguration: {
                    vectorSearchConfiguration: {
                        numberOfResults: 10,
                    },
                },
            },
        ],
        streamingConfigurations: initialData?.streamingConfigurations || {
            streamFinalResponse: false,
        },
        name: initialData?.name || "",
    });

    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [isLoadingKnowledgeBases, setIsLoadingKnowledgeBases] = useState(false);

    const [bedrockAgent, setBedrockAgent] = useState<BedrockAgent[]>([]);
    const [isLoadingAgents, setIsLoadingAgents] = useState(false);

    const [agentAliases, setAgentAliases] = useState<BedrockAgentAlias[]>([]);
    const [isLoadingAgentAliases, setIsLoadingAgentAliases] = useState(false);

    // Add search type options
    const searchTypeOptions = [
        { label: "Hybrid", value: "HYBRID" },
        { label: "Semantic", value: "SEMANTIC" },
    ];

    // Track override search enabled state for each knowledge base
    const [overrideSearchEnabled, setOverrideSearchEnabled] = useState<boolean[]>(
        initialData?.knowledgeBaseConfigurations?.map(
            (kb) => !!kb.retrievalConfiguration?.vectorSearchConfiguration?.overrideSearchType,
        ) || [false],
    );

    // Effects
    useEffect(() => {
        const fetchBedrockAgents = async () => {
            setIsLoadingAgents(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({ query: listBedrockAgentsQuery });
                setBedrockAgent(result.data.listBedrockAgents);
            } catch (error) {
                console.error("Failed to fetch Amazon Bedrock Agents:", error);
            } finally {
                setIsLoadingAgents(false);
            }
        };

        fetchBedrockAgents();
    }, []);

    // Add effect to fetch agent aliases when agent ID changes
    useEffect(() => {
        if (!config.agentId) {
            setAgentAliases([]);
            return;
        }

        const fetchAgentAliases = async () => {
            setIsLoadingAgentAliases(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({
                    query: listAgentAliasesQuery,
                    variables: { agentId: config.agentId },
                });
                setAgentAliases(result.data.listAgentAliases);
            } catch (error) {
                console.error("Failed to fetch agent aliases:", error);
            } finally {
                setIsLoadingAgentAliases(false);
            }
        };

        fetchAgentAliases();
    }, [config.agentId]);

    useEffect(() => {
        if (!config.agentAliasId) {
            setKnowledgeBases([]);
            return;
        }

        const fetchAgentKnowledgeBases = async () => {
            setIsLoadingKnowledgeBases(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({
                    query: listAgentKnowledgeBasesQuery,
                    variables: {
                        agentId: config.agentId,
                        agentVersion:
                            agentAliases.find((alias) => alias.id === config.agentAliasId)
                                ?.version || "DRAFT",
                    },
                });
                setKnowledgeBases(result.data.listAgentKnowledgeBases);
            } catch (error) {
                console.error("Failed to fetch agent knowledge bases:", error);
            } finally {
                setIsLoadingKnowledgeBases(false);
            }
        };

        fetchAgentKnowledgeBases();
    }, [config.agentAliasId]);

    const updateConfig = (path: string, value: any) => {
        setConfig((prev) => {
            const newConfig = { ...prev };
            const keys = path.split(".");
            let current: any = newConfig;

            for (let i = 0; i < keys.length - 1; i++) {
                if (!current[keys[i]]) {
                    current[keys[i]] = {};
                }
                current = current[keys[i]];
            }
            current[keys[keys.length - 1]] = value;

            return newConfig;
        });
    };

    const updateKnowledgeBaseConfig = (index: number, field: string, value: any) => {
        const newConfigs = [...config.knowledgeBaseConfigurations];
        const keys = field.split(".");
        let current: any = newConfigs[index];

        for (let i = 0; i < keys.length - 1; i++) {
            if (!current[keys[i]]) {
                current[keys[i]] = {};
            }
            current = current[keys[i]];
        }
        current[keys[keys.length - 1]] = value;

        setConfig({
            ...config,
            knowledgeBaseConfigurations: newConfigs,
        });
    };

    const addKnowledgeBase = () => {
        setConfig({
            ...config,
            knowledgeBaseConfigurations: [
                ...config.knowledgeBaseConfigurations,
                {
                    knowledgeBaseId: "",
                    retrievalConfiguration: {
                        vectorSearchConfiguration: {
                            numberOfResults: 10,
                        },
                    },
                },
            ],
        });
    };

    const removeKnowledgeBase = (index: number) => {
        if (config.knowledgeBaseConfigurations.length > 1) {
            const newConfigs = [...config.knowledgeBaseConfigurations];
            newConfigs.splice(index, 1);
            setConfig({
                ...config,
                knowledgeBaseConfigurations: newConfigs,
            });
        }
    };

    const steps = [
        {
            title: "Basic Configuration",
            content: (
                <Container header={<Header variant="h2">Basic Settings</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField
                            label="Configuration Name"
                            description="A unique name for this configuration"
                            errorText={
                                config.name.includes(" ")
                                    ? "Configuration name cannot contain spaces"
                                    : config.name.trim() === ""
                                      ? "Configuration name is required"
                                      : ""
                            }
                        >
                            <Input
                                value={config.name || ""}
                                onChange={({ detail }) => updateConfig("name", detail.value)}
                                placeholder="Enter configuration name"
                                invalid={config.name.trim() === "" || config.name.includes(" ")}
                            />
                        </FormField>
                        <FormField label="Agent" description="Select the Bedrock agent to use">
                            <Select
                                selectedOption={
                                    bedrockAgent.find((agent) => agent.id === config.agentId)
                                        ? {
                                              label: bedrockAgent.find(
                                                  (agent) => agent.id === config.agentId,
                                              )!.name,
                                              value: config.agentId,
                                          }
                                        : null
                                }
                                onChange={({ detail }) => {
                                    updateConfig("agentId", detail.selectedOption?.value || "");
                                    // Clear agent alias when agent changes
                                    updateConfig("agentAliasId", "");
                                }}
                                options={bedrockAgent.map((agent) => ({
                                    label: agent.name,
                                    value: agent.id,
                                }))}
                                placeholder="Choose a Bedrock agent"
                                statusType={isLoadingAgents ? "loading" : undefined}
                                loadingText="Loading Bedrock agents..."
                            />
                        </FormField>

                        <FormField
                            label="Agent Alias"
                            description="Select the alias of the Bedrock agent"
                        >
                            <Select
                                selectedOption={
                                    agentAliases.find((alias) => alias.id === config.agentAliasId)
                                        ? {
                                              label: agentAliases.find(
                                                  (alias) => alias.id === config.agentAliasId,
                                              )!.name,
                                              value: config.agentAliasId,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    updateConfig("agentAliasId", detail.selectedOption?.value || "")
                                }
                                options={agentAliases.map((alias) => ({
                                    label: alias.name,
                                    value: alias.id,
                                }))}
                                placeholder="Choose an agent alias"
                                disabled={!config.agentId}
                                statusType={isLoadingAgentAliases ? "loading" : undefined}
                                loadingText="Loading agent aliases..."
                            />
                        </FormField>
                        <FormField
                            label="Streaming"
                            description="Enable streaming for the final response"
                        >
                            <Checkbox
                                checked={
                                    config.streamingConfigurations?.streamFinalResponse || false
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "streamingConfigurations.streamFinalResponse",
                                        detail.checked,
                                    )
                                }
                            >
                                Stream Final Response
                            </Checkbox>
                        </FormField>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Knowledge Base Configuration",
            content: (
                <Container header={<Header variant="h2">Knowledge Base Settings</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        {config.knowledgeBaseConfigurations.map((kbConfig, index) => (
                            <Box key={index}>
                                <Container
                                    header={
                                        <Header variant="h3">{`Knowledge Base ${index + 1}`}</Header>
                                    }
                                >
                                    <SpaceBetween direction="vertical" size="l">
                                        <FormField
                                            label="Knowledge Base"
                                            description="Select the knowledge base to use"
                                        >
                                            <Select
                                                selectedOption={
                                                    knowledgeBases.find(
                                                        (kb) => kb.id === kbConfig.knowledgeBaseId,
                                                    )
                                                        ? {
                                                              label: knowledgeBases.find(
                                                                  (kb) =>
                                                                      kb.id ===
                                                                      kbConfig.knowledgeBaseId,
                                                              )!.name,
                                                              value: kbConfig.knowledgeBaseId,
                                                          }
                                                        : null
                                                }
                                                onChange={({ detail }) =>
                                                    updateKnowledgeBaseConfig(
                                                        index,
                                                        "knowledgeBaseId",
                                                        detail.selectedOption?.value || "",
                                                    )
                                                }
                                                options={knowledgeBases.map((kb) => ({
                                                    label: kb.name,
                                                    value: kb.id,
                                                }))}
                                                placeholder="Choose a knowledge base"
                                                statusType={
                                                    isLoadingKnowledgeBases ? "loading" : undefined
                                                }
                                                loadingText="Loading knowledge bases..."
                                            />
                                        </FormField>
                                        <FormField
                                            label="Number of Results"
                                            description="Number of search results to retrieve (1-100)"
                                        >
                                            <Slider
                                                value={
                                                    kbConfig.retrievalConfiguration
                                                        .vectorSearchConfiguration.numberOfResults
                                                }
                                                onChange={({ detail }) =>
                                                    updateKnowledgeBaseConfig(
                                                        index,
                                                        "retrievalConfiguration.vectorSearchConfiguration.numberOfResults",
                                                        detail.value,
                                                    )
                                                }
                                                min={1}
                                                max={100}
                                                step={1}
                                                hideFillLine={false}
                                            />
                                            <Box variant="small" color="text-body-secondary">
                                                Current value:{" "}
                                                {
                                                    kbConfig.retrievalConfiguration
                                                        .vectorSearchConfiguration.numberOfResults
                                                }
                                            </Box>
                                        </FormField>
                                        <FormField
                                            label="Search Type"
                                            description="The search type defines how data sources in the Knowledge Base are queried on the vector store"
                                        >
                                            <Checkbox
                                                checked={overrideSearchEnabled[index] || false}
                                                onChange={({ detail }) => {
                                                    const newOverrideSearchEnabled = [
                                                        ...overrideSearchEnabled,
                                                    ];
                                                    newOverrideSearchEnabled[index] =
                                                        detail.checked;
                                                    setOverrideSearchEnabled(
                                                        newOverrideSearchEnabled,
                                                    );

                                                    if (!detail.checked) {
                                                        updateKnowledgeBaseConfig(
                                                            index,
                                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                                            undefined,
                                                        );
                                                    } else {
                                                        updateKnowledgeBaseConfig(
                                                            index,
                                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                                            "HYBRID",
                                                        );
                                                    }
                                                }}
                                            >
                                                Override
                                            </Checkbox>
                                        </FormField>
                                        {overrideSearchEnabled[index] && (
                                            <FormField>
                                                <Select
                                                    selectedOption={
                                                        searchTypeOptions.find(
                                                            (opt) =>
                                                                opt.value ===
                                                                kbConfig.retrievalConfiguration
                                                                    .vectorSearchConfiguration
                                                                    .overrideSearchType,
                                                        ) || null
                                                    }
                                                    onChange={({ detail }) =>
                                                        updateKnowledgeBaseConfig(
                                                            index,
                                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                                            detail.selectedOption?.value,
                                                        )
                                                    }
                                                    options={searchTypeOptions}
                                                    placeholder="Choose search type"
                                                />
                                            </FormField>
                                        )}
                                        {config.knowledgeBaseConfigurations.length > 1 && (
                                            <Box textAlign="right">
                                                <Button
                                                    onClick={() => removeKnowledgeBase(index)}
                                                    variant="link"
                                                >
                                                    Remove Knowledge Base
                                                </Button>
                                            </Box>
                                        )}
                                    </SpaceBetween>
                                </Container>
                            </Box>
                        ))}
                        <Box textAlign="right">
                            <Button
                                onClick={addKnowledgeBase}
                                variant="link"
                                disabled={knowledgeBases.length < 2}
                            >
                                Add Knowledge Base
                            </Button>
                        </Box>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Review",
            content: (
                <Container header={<Header variant="h2">Review Configuration</Header>}>
                    <SpaceBetween direction="vertical" size="m">
                        <Alert type="info" header="Configuration Summary">
                            Review your settings before creating the configuration.
                        </Alert>
                        <Box padding="m" variant="code">
                            <pre style={{ margin: 0, overflow: "auto" }}>
                                {JSON.stringify(config, null, 2)}
                            </pre>
                        </Box>
                    </SpaceBetween>
                </Container>
            ),
        },
    ];

    const isStepValid = (stepIndex: number): boolean => {
        switch (stepIndex) {
            case 0:
                return (
                    config.name.trim() !== "" &&
                    config.agentId.trim() !== "" &&
                    config.agentAliasId.trim() !== ""
                );
            case 1:
                return config.knowledgeBaseConfigurations.every(
                    (kb) => kb.knowledgeBaseId.trim() !== "",
                );
            case 2:
                return true;
            default:
                return false;
        }
    };

    return (
        <Modal
            visible={true}
            onDismiss={onCancel}
            header="Bedrock Agent Mode Configuration"
            size="max"
            closeAriaLabel="Close wizard"
        >
            <Wizard
                steps={steps}
                activeStepIndex={activeStepIndex}
                onNavigate={({ detail }) => setActiveStepIndex(detail.requestedStepIndex)}
                onCancel={onCancel}
                onSubmit={() => onSubmit(config)}
                i18nStrings={{
                    stepNumberLabel: (stepNumber) => `Step ${stepNumber}`,
                    collapsedStepsLabel: (stepNumber, stepsCount) =>
                        `Step ${stepNumber} of ${stepsCount}`,
                    cancelButton: "Cancel",
                    previousButton: "Previous",
                    nextButton: "Next",
                    submitButton: "Create configuration",
                }}
                isLoadingNextStep={!isStepValid(activeStepIndex)}
            />
        </Modal>
    );
}
