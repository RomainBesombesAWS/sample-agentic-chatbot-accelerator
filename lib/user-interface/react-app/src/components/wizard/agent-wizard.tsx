// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import {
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
import { KnowledgeBase } from "../../API";
import { listKnowledgeBases as listKnowledgeBasesQuery } from "../../graphql/queries";

import { generateClient } from "aws-amplify/api";
import { useEffect, useState } from "react";
import { AgentConfigurationData } from "./types";

interface AgentConfigurationWizardProps {
    onSubmit: (config: AgentConfigurationData) => void;
    onCancel: () => void;
    initialData?: Partial<AgentConfigurationData>;
}

export default function AgentConfigurationWizard({
    onSubmit,
    onCancel,
    initialData,
}: AgentConfigurationWizardProps) {
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [config, setConfig] = useState<AgentConfigurationData>({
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
        name: initialData?.name || "",
    });

    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [isLoadingKnowledgeBases, setIsLoadingKnowledgeBases] = useState(false);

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
        const fetchKnowledgeBases = async () => {
            setIsLoadingKnowledgeBases(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({ query: listKnowledgeBasesQuery });
                setKnowledgeBases(result.data.listKnowledgeBases);
            } catch (error) {
                console.error("Failed to fetch knowledge bases:", error);
            } finally {
                setIsLoadingKnowledgeBases(false);
            }
        };

        fetchKnowledgeBases();
    }, []);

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
                        >
                            <Input
                                value={config.name || ""}
                                onChange={({ detail }) => updateConfig("name", detail.value)}
                                placeholder="Enter configuration name"
                            />
                        </FormField>
                        <FormField label="Agent ID" description="The ID of the Bedrock agent">
                            <Input
                                value={config.agentId}
                                onChange={({ detail }) => updateConfig("agentId", detail.value)}
                                placeholder="Enter agent ID"
                            />
                        </FormField>
                        <FormField
                            label="Agent Alias ID"
                            description="The alias ID of the Bedrock agent"
                        >
                            <Input
                                value={config.agentAliasId}
                                onChange={({ detail }) =>
                                    updateConfig("agentAliasId", detail.value)
                                }
                                placeholder="Enter agent alias ID"
                            />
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
                            <Button onClick={addKnowledgeBase} variant="link">
                                Add Knowledge Base
                            </Button>
                        </Box>
                    </SpaceBetween>
                </Container>
            ),
        },
    ];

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
            />
        </Modal>
    );
}
