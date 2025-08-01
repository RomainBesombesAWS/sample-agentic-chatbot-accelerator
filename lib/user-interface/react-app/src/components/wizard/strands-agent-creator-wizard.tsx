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
    SpaceBetween,
    Textarea,
    Wizard,
} from "@cloudscape-design/components";
import { generateClient } from "aws-amplify/api";
import { useEffect, useState } from "react";
import { KnowledgeBase } from "../../API";
import { listKnowledgeBases as listKnowledgeBasesQuery } from "../../graphql/queries";
import { AgentTool, AwsStrandsAgentConfiguration } from "./types";

interface StrandsAgentCreatorWizardProps {
    onSubmit: (config: AwsStrandsAgentConfiguration) => void;
    onCancel: () => void;
    initialData?: Partial<AwsStrandsAgentConfiguration>;
}

export default function StrandsAgentCreatorWizard({
    onSubmit,
    onCancel,
    initialData,
}: StrandsAgentCreatorWizardProps) {
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
    const [config, setConfig] = useState<AwsStrandsAgentConfiguration>({
        instructions: initialData?.instructions || "",
        tools: initialData?.tools || [],
        toolParameters: initialData?.toolParameters || {},
    });

    const apiClient = generateClient();

    useEffect(() => {
        const fetchKnowledgeBases = async () => {
            try {
                const result = await apiClient.graphql({ query: listKnowledgeBasesQuery });
                setKnowledgeBases(result.data!.listKnowledgeBases);
            } catch (error) {
                console.error("Failed to fetch knowledge bases:", error);
            }
        };
        fetchKnowledgeBases();
    }, []);

    const addTool = (toolName: string, invokeSubAgent: boolean = false) => {
        if (toolName === "retrieve_from_kb") {
            // Don't add retrieve_from_kb directly - it will be added when KB is selected
            return;
        }

        const newTool: AgentTool = { name: toolName, invokeSubAgent };
        setConfig((prev) => ({
            ...prev,
            tools: [...prev.tools, newTool],
            toolParameters: {
                ...prev.toolParameters,
                [toolName]: {},
            },
        }));
    };

    const removeTool = (toolName: string) => {
        setConfig((prev) => {
            const newToolParameters = { ...prev.toolParameters };
            delete newToolParameters[toolName];

            return {
                ...prev,
                tools: prev.tools.filter((tool) => tool.name !== toolName),
                toolParameters: newToolParameters,
            };
        });
    };

    const addKnowledgeBase = (kbId: string) => {
        const toolName = `retrieve_from_kb_${kbId}`;
        const newTool: AgentTool = { name: toolName, invokeSubAgent: false };

        // TODO add all the retrieval configuration parameters
        setConfig((prev) => ({
            ...prev,
            tools: [...prev.tools, newTool],
            toolParameters: {
                ...prev.toolParameters,
                [toolName]: {
                    retrieval_cfg: {
                        vectorSearchConfiguration: {
                            numberOfResults: "5",
                        },
                    },
                    kb_id: kbId,
                },
            },
        }));
    };

    const updateToolParameter = (toolName: string, paramPath: string, value: any) => {
        setConfig((prev) => {
            const newToolParameters = { ...prev.toolParameters };
            const keys = paramPath.split(".");
            let current = (newToolParameters[toolName] = { ...newToolParameters[toolName] });

            for (let i = 0; i < keys.length - 1; i++) {
                current[keys[i]] = { ...current[keys[i]] };
                current = current[keys[i]];
            }
            current[keys[keys.length - 1]] = value;

            return {
                ...prev,
                toolParameters: newToolParameters,
            };
        });
    };

    // TODO replace with
    const availableTools = [
        { label: "Code Interpreter", value: "code_interpreter" },
        { label: "Web Search", value: "web_search" },
        { label: "Custom Tool", value: "custom_tool" },
    ];

    const availableKnowledgeBases = knowledgeBases
        .filter((kb) => !config.tools.some((tool) => tool.name === `retrieve_from_kb_${kb.id}`))
        .map((kb: KnowledgeBase) => ({
            label: kb.description ? kb.description : kb.name,
            value: kb.id,
        }));

    const steps = [
        {
            title: "Basic Configuration",
            content: (
                <Container header={<Header variant="h2">Agent Instructions</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField
                            label="Instructions"
                            description="Provide detailed instructions for your agent"
                            errorText={
                                config.instructions.trim() === "" ? "Instructions are required" : ""
                            }
                        >
                            <Textarea
                                value={config.instructions}
                                onChange={({ detail }) =>
                                    setConfig((prev) => ({ ...prev, instructions: detail.value }))
                                }
                                placeholder="Enter agent instructions..."
                                rows={8}
                                invalid={config.instructions.trim() === ""}
                            />
                        </FormField>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Tools Configuration",
            content: (
                <Container header={<Header variant="h2">Configure Tools</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <Container header={<Header variant="h3">Add Tools</Header>}>
                            <SpaceBetween direction="vertical" size="m">
                                <FormField label="Available Tools">
                                    <Select
                                        placeholder="Select a tool to add"
                                        options={availableTools.filter(
                                            (tool) =>
                                                !config.tools.some((t) => t.name === tool.value),
                                        )}
                                        onChange={({ detail }) => {
                                            if (detail.selectedOption) {
                                                addTool(detail.selectedOption.value);
                                            }
                                        }}
                                        selectedOption={null}
                                    />
                                </FormField>

                                <FormField label="Knowledge Bases">
                                    <Select
                                        placeholder={
                                            availableKnowledgeBases.length === 0
                                                ? "No additional knowledge bases available"
                                                : "Select a knowledge base to add"
                                        }
                                        options={availableKnowledgeBases}
                                        disabled={availableKnowledgeBases.length === 0}
                                        onChange={({ detail }) => {
                                            if (detail.selectedOption) {
                                                addKnowledgeBase(detail.selectedOption.value);
                                            }
                                        }}
                                        selectedOption={null}
                                    />
                                </FormField>
                            </SpaceBetween>
                        </Container>

                        <Container header={<Header variant="h3">Selected Tools</Header>}>
                            <SpaceBetween direction="vertical" size="m">
                                {config.tools.length === 0 ? (
                                    <Alert type="info">No tools selected yet</Alert>
                                ) : (
                                    config.tools.map((tool, index) => (
                                        <Container
                                            key={index}
                                            header={<Header variant="h4">{tool.name}</Header>}
                                        >
                                            <SpaceBetween direction="vertical" size="s">
                                                {!tool.name.startsWith("retrieve_from_kb_") && (
                                                    <Checkbox
                                                        checked={tool.invokeSubAgent}
                                                        onChange={({ detail }) => {
                                                            const newTools = [...config.tools];
                                                            newTools[index].invokeSubAgent =
                                                                detail.checked;
                                                            setConfig((prev) => ({
                                                                ...prev,
                                                                tools: newTools,
                                                            }));
                                                        }}
                                                    >
                                                        Invoke Sub Agent
                                                    </Checkbox>
                                                )}

                                                {tool.name.startsWith("retrieve_from_kb_") && (
                                                    <FormField label="Number of Results">
                                                        <Input
                                                            type="number"
                                                            value={
                                                                config.toolParameters[tool.name]
                                                                    ?.retrieval_cfg
                                                                    ?.vectorSearchConfiguration
                                                                    ?.numberOfResults || "5"
                                                            }
                                                            onChange={({ detail }) =>
                                                                updateToolParameter(
                                                                    tool.name,
                                                                    "retrieval_cfg.vectorSearchConfiguration.numberOfResults",
                                                                    detail.value,
                                                                )
                                                            }
                                                        />
                                                    </FormField>
                                                )}

                                                <Button
                                                    variant="link"
                                                    onClick={() => removeTool(tool.name)}
                                                >
                                                    Remove Tool
                                                </Button>
                                            </SpaceBetween>
                                        </Container>
                                    ))
                                )}
                            </SpaceBetween>
                        </Container>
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
                            Review your agent configuration before creating.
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

    const isStepValid = (stepIndex: number) => {
        if (stepIndex === 0) {
            return config.instructions.trim() !== "";
        }
        return true;
    };

    return (
        <Modal visible={true} onDismiss={onCancel} header="Create Strands Agent" size="max">
            <Wizard
                i18nStrings={{
                    stepNumberLabel: (stepNumber) => `Step ${stepNumber}`,
                    collapsedStepsLabel: (stepNumber, stepsCount) =>
                        `Step ${stepNumber} of ${stepsCount}`,
                    navigationAriaLabel: "Steps",
                    cancelButton: "Cancel",
                    previousButton: "Previous",
                    nextButton: "Next",
                    submitButton: "Create Agent",
                }}
                onNavigate={({ detail }) => setActiveStepIndex(detail.requestedStepIndex)}
                activeStepIndex={activeStepIndex}
                onCancel={onCancel}
                onSubmit={() => onSubmit(config)}
                steps={steps.map((step) => ({
                    title: step.title,
                    content: step.content,
                }))}
                isLoadingNextStep={!isStepValid(activeStepIndex)}
            />
        </Modal>
    );
}
