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
    Textarea,
    Wizard,
} from "@cloudscape-design/components";
import { KnowledgeBase } from "../../API";
import { AppContext } from "../../common/app-context";
import { listKnowledgeBases as listKnowledgeBasesQuery } from "../../graphql/queries";

import { generateClient } from "aws-amplify/api";
import { useContext, useEffect, useState } from "react";
import { KnowledgeBaseConfigurationData } from "./types";

interface KnowledgeBaseConfigurationWizardProps {
    onSubmit: (config: KnowledgeBaseConfigurationData) => void;
    onCancel: () => void;
    initialData?: Partial<KnowledgeBaseConfigurationData>;
}

const defaultGenerationPrompt = `You are a question answering agent. I will provide you with a set of search results. The user will provide you with a question. Your job is to answer the user's question using only information from the search results. If the search results do not contain information that can answer the question, please state that you could not find an exact answer to the question.
Just because the user asserts a fact does not mean it is true, make sure to double check the search results to validate a user's assertion.

Here are the search results in numbered order:
$search_results$

$output_format_instructions$`;
const defaultNovaGenerationPrompt = `A chat between a curious User and an artificial intelligence Bot. The Bot gives helpful, detailed, and polite answers to the User's questions.

In this session, the model has access to set of search results and a user's question, your job is to answer the user's question using only information from the search results. You must follow the following guidelines:

- If the search results do not contain information that can answer the question, please respond with "Sorry I could not find an exact answer to the question".
- Remember to add a citation to the end of your response using markers like %[1]%, %[2]%, %[3]%, etc for the corresponding passage supports the response.
- Always add a brief explanation to your answer. Make the response concise but comprehensive.

Now, below is a list of texts and/or images retrieved for user's question. Read them carefully and then follow my instructions:

$search_results$

Using the information from above search results to provide answer to user's question. In your answer make sure to first quote the images (by mentioning image title or image ID) from which you can identify relevant information, then followed by your reasoning steps and answer.

$output_format_instructions$

Here is the user's query:
$query$`;

export default function KnowledgeBaseConfigurationWizard({
    onSubmit,
    onCancel,
    initialData,
}: KnowledgeBaseConfigurationWizardProps) {
    const appConfig = useContext(AppContext);

    const [modelOptions, setModelOptions] = useState<{ label: string; value: string }[]>([]);

    useEffect(() => {
        if (appConfig && appConfig.aws_bedrock_supported_models) {
            const models = Object.entries(appConfig.aws_bedrock_supported_models).map(
                ([label, value]) => {
                    // Replace [REGION-PREFIX] with 'us' as shown in your hardcoded example
                    const modelValue = value.replace(
                        "[REGION-PREFIX]",
                        appConfig.aws_project_region.split("-")[0],
                    );
                    return { label, value: modelValue };
                },
            );
            setModelOptions(models);
        }
    }, [appConfig]);

    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [config, setConfig] = useState<KnowledgeBaseConfigurationData>({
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

    const [overridePromptEnabled, setOverridePromptEnabled] = useState(
        !!initialData?.generationConfiguration?.promptTemplate?.textPromptTemplate,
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
                if (!current[keys[i]]) {
                    current[keys[i]] = {};
                }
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
                <Container>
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
                                value={config.name}
                                onChange={({ detail }) => updateConfig("name", detail.value)}
                                placeholder="Enter configuration name"
                                invalid={config.name.trim() === "" || config.name.includes(" ")}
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
            title: "Generation Parameters",
            content: (
                <Container>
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
                        <FormField
                            label="Generation Prompt"
                            description="Customize the system prompt that is used to generate the answer based on search results."
                        >
                            <Checkbox
                                checked={overridePromptEnabled}
                                onChange={({ detail }) => {
                                    setOverridePromptEnabled(detail.checked);
                                    if (!detail.checked) {
                                        updateConfig(
                                            "generationConfiguration.promptTemplate",
                                            undefined,
                                        );
                                    } else {
                                        updateConfig(
                                            "generationConfiguration.promptTemplate.textPromptTemplate",
                                            config.modelArn.includes("nova")
                                                ? defaultNovaGenerationPrompt
                                                : defaultGenerationPrompt,
                                        );
                                    }
                                }}
                            >
                                Override
                            </Checkbox>
                        </FormField>
                        {overridePromptEnabled && (
                            <FormField>
                                <Textarea
                                    value={
                                        config.generationConfiguration.promptTemplate
                                            ?.textPromptTemplate || ""
                                    }
                                    onChange={({ detail }) =>
                                        updateConfig(
                                            "generationConfiguration.promptTemplate.textPromptTemplate",
                                            detail.value,
                                        )
                                    }
                                    placeholder="Enter your custom system prompt..."
                                    rows={10}
                                />
                            </FormField>
                        )}
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Retriever Configuration",
            content: (
                <Container>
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
                            label="Search Type"
                            description="The search type defines how data sources in the Knowledge Base are queried on the vector store"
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
                                Override
                            </Checkbox>
                        </FormField>
                        {overrideSearchEnabled && (
                            <FormField>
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
            size="max"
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
                isLoadingNextStep={!isStepValid(activeStepIndex)}
            />
        </Modal>
    );
}
