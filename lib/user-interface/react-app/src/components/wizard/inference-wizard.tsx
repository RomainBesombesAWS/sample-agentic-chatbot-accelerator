// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import {
    Alert,
    Box,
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
import { ConfigurationData } from "./types";

interface ConfigurationWizardProps {
    onSubmit: (config: ConfigurationData) => void;
    onCancel: () => void;
    initialData?: Partial<ConfigurationData>;
}

const modelOptions = [
    { label: "Claude 3.5 Haiku", value: "us.anthropic.claude-3-5-haiku-20241022-v1:0" },
    { label: "Claude 3.5 Sonnet", value: "us.anthropic.claude-3-5-sonnet-20241022-v2:0" },
];

export default function ConfigurationWizard({
    onSubmit,
    onCancel,
    initialData,
}: ConfigurationWizardProps) {
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [config, setConfig] = useState<ConfigurationData>({
        knowledgeBaseId: initialData?.knowledgeBaseId || "",
        modelArn: initialData?.modelArn || "us.anthropic.claude-3-5-haiku-20241022-v1:0",
        generationConfiguration: {
            inferenceConfig: {
                textInferenceConfig: {
                    maxTokens:
                        initialData?.generationConfiguration?.inferenceConfig?.textInferenceConfig
                            ?.maxTokens || 1500,
                    temperature:
                        initialData?.generationConfiguration?.inferenceConfig?.textInferenceConfig
                            ?.temperature || 0.2,
                    topP:
                        initialData?.generationConfiguration?.inferenceConfig?.textInferenceConfig
                            ?.topP || 0.999,
                },
            },
        },
        retrievalConfiguration: {
            vectorSearchConfiguration: {
                numberOfResults:
                    initialData?.retrievalConfiguration?.vectorSearchConfiguration
                        ?.numberOfResults || 10,
            },
        },
        name: initialData?.name || "",
    });

    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [isLoadingKnowledgeBases, setIsLoadingKnowledgeBases] = useState(false);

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

    // Add search type options
    const searchTypeOptions = [
        { label: "Hybrid", value: "HYBRID" },
        { label: "Semantic", value: "SEMANTIC" },
    ];

    // Add state for override enabled
    const [overrideSearchEnabled, setOverrideSearchEnabled] = useState(
        !!initialData?.retrievalConfiguration?.vectorSearchConfiguration?.overrideSearchType,
    );

    const updateConfig = (path: string, value: any) => {
        setConfig((prev) => {
            const newConfig = { ...prev };
            const keys = path.split(".");
            let current: any = newConfig;

            for (let i = 0; i < keys.length - 1; i++) {
                current = current[keys[i]];
            }
            current[keys[keys.length - 1]] = value;

            return newConfig;
        });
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
                                value={config.name}
                                onChange={({ detail }) => updateConfig("name", detail.value)}
                                placeholder="Enter configuration name"
                            />
                        </FormField>
                        <FormField
                            label="Knowledge Base"
                            description="Select the knowledge base to use"
                        >
                            <Select
                                selectedOption={
                                    knowledgeBases.find((kb) => kb.id === config.knowledgeBaseId)
                                        ? {
                                              label: knowledgeBases.find(
                                                  (kb) => kb.id === config.knowledgeBaseId,
                                              )!.name,
                                              value: config.knowledgeBaseId,
                                          }
                                        : null
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "knowledgeBaseId",
                                        detail.selectedOption?.value || "",
                                    )
                                }
                                options={knowledgeBases.map((kb) => ({
                                    label: kb.name,
                                    value: kb.id,
                                }))}
                                placeholder="Choose a knowledge base"
                                statusType={isLoadingKnowledgeBases ? "loading" : undefined}
                                loadingText="Loading knowledge bases..."
                            />
                        </FormField>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Generation Configuration",
            content: (
                <Container header={<Header variant="h2">Model Settings</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField label="Model" description="Select the AI model to use">
                            <Select
                                selectedOption={
                                    modelOptions.find((opt) => opt.value === config.modelArn) ||
                                    null
                                }
                                onChange={({ detail }) =>
                                    updateConfig("modelArn", detail.selectedOption?.value || "")
                                }
                                options={modelOptions}
                                placeholder="Choose a model"
                            />
                        </FormField>
                        <FormField
                            label="Max Tokens"
                            description="Maximum number of tokens to generate (1-4000)"
                        >
                            <Slider
                                value={
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.maxTokens
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "generationConfiguration.inferenceConfig.textInferenceConfig.maxTokens",
                                        detail.value,
                                    )
                                }
                                min={100}
                                max={4000}
                                step={100}
                                tickMarks
                                hideFillLine={false}
                            />
                            <Box variant="small" color="text-body-secondary">
                                Current value:{" "}
                                {
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.maxTokens
                                }
                            </Box>
                        </FormField>
                        <FormField
                            label="Temperature"
                            description="Controls randomness in the output (0.0-1.0)"
                        >
                            <Slider
                                value={
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.temperature
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "generationConfiguration.inferenceConfig.textInferenceConfig.temperature",
                                        detail.value,
                                    )
                                }
                                min={0}
                                max={1}
                                step={0.05}
                                tickMarks
                                hideFillLine={false}
                            />
                            <Box variant="small" color="text-body-secondary">
                                Current value:{" "}
                                {
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.temperature
                                }
                            </Box>
                        </FormField>
                        <FormField
                            label="Top P"
                            description="Controls diversity via nucleus sampling (0.0-1.0)"
                        >
                            <Slider
                                value={
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.topP
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "generationConfiguration.inferenceConfig.textInferenceConfig.topP",
                                        detail.value,
                                    )
                                }
                                min={0}
                                max={1.0}
                                step={0.001}
                                // tickMarks
                                hideFillLine={false}
                            />
                            <Box variant="small" color="text-body-secondary">
                                Current value:{" "}
                                {
                                    config.generationConfiguration.inferenceConfig
                                        .textInferenceConfig.topP
                                }
                            </Box>
                        </FormField>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Retriever Configuration",
            content: (
                <Container header={<Header variant="h2">Advanced Settings</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField
                            label="Number of Results"
                            description="Number of search results to retrieve (1-100)"
                        >
                            <Slider
                                value={
                                    config.retrievalConfiguration.vectorSearchConfiguration
                                        .numberOfResults
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "retrievalConfiguration.vectorSearchConfiguration.numberOfResults",
                                        detail.value,
                                    )
                                }
                                min={1}
                                max={100}
                                step={1}
                                // tickMarks
                                hideFillLine={false}
                            />
                            <Box variant="small" color="text-body-secondary">
                                Current value:{" "}
                                {
                                    config.retrievalConfiguration.vectorSearchConfiguration
                                        .numberOfResults
                                }
                            </Box>
                        </FormField>
                        <FormField
                            label="Override Search Type"
                            description="Override the default search behavior"
                        >
                            <Checkbox
                                checked={overrideSearchEnabled}
                                onChange={({ detail }) => {
                                    setOverrideSearchEnabled(detail.checked);
                                    if (!detail.checked) {
                                        updateConfig(
                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                            undefined,
                                        );
                                    } else {
                                        updateConfig(
                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                            "HYBRID",
                                        );
                                    }
                                }}
                            >
                                Enable search type override
                            </Checkbox>
                        </FormField>
                        {overrideSearchEnabled && (
                            <FormField
                                label="Search Type"
                                description="Select the search type to use"
                            >
                                <Select
                                    selectedOption={
                                        searchTypeOptions.find(
                                            (opt) =>
                                                opt.value ===
                                                config.retrievalConfiguration
                                                    .vectorSearchConfiguration.overrideSearchType,
                                        ) || null
                                    }
                                    onChange={({ detail }) =>
                                        updateConfig(
                                            "retrievalConfiguration.vectorSearchConfiguration.overrideSearchType",
                                            detail.selectedOption?.value,
                                        )
                                    }
                                    options={searchTypeOptions}
                                    placeholder="Choose search type"
                                />
                            </FormField>
                        )}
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
                        <Box>
                            <pre
                                style={{
                                    background: "#f8f9fa",
                                    padding: "16px",
                                    borderRadius: "4px",
                                    fontSize: "14px",
                                    overflow: "auto",
                                }}
                            >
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
                return config.name.trim() !== "" && config.knowledgeBaseId.trim() !== "";
            case 1:
                return config.modelArn !== "";
            case 2:
            case 3:
                return true;
            default:
                return false;
        }
    };

    return (
        <Modal
            visible={true}
            onDismiss={onCancel}
            header="Knowledge Base Mode Configuration"
            size="large"
            closeAriaLabel="Close wizard"
        >
            <Wizard
                i18nStrings={{
                    stepNumberLabel: (stepNumber) => `Step ${stepNumber}`,
                    collapsedStepsLabel: (stepNumber, stepsCount) =>
                        `Step ${stepNumber} of ${stepsCount}`,
                    navigationAriaLabel: "Steps",
                    cancelButton: "Cancel",
                    previousButton: "Previous",
                    nextButton: "Next",
                    submitButton: "Create Configuration",
                    optional: "optional",
                }}
                onNavigate={({ detail }) => setActiveStepIndex(detail.requestedStepIndex)}
                activeStepIndex={activeStepIndex}
                onCancel={onCancel}
                onSubmit={() => onSubmit(config)}
                steps={steps.map((step, index) => ({
                    title: step.title,
                    content: step.content,
                    isOptional: false,
                    description:
                        index === 0
                            ? "Configure basic settings"
                            : index === 1
                              ? "Select model and inference parameters"
                              : index === 2
                                ? "Select parameters to tune the retrieval from the knowledge base"
                                : "Review and confirm your configuration",
                }))}
                isLoadingNextStep={false}
                allowSkipTo={false}
            />
        </Modal>
    );
}
