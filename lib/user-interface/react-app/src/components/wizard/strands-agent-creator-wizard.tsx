// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------

import {
    Alert,
    Box,
    Button,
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
import { KnowledgeBase, Tool } from "../../API";
import {
    listAvailableTools as listAvailableToolsQuery,
    listKnowledgeBases as listKnowledgeBasesQuery,
} from "../../graphql/queries";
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
        agentName: initialData?.agentName || "",
        instructions: initialData?.instructions || "",
        tools: initialData?.tools || [],
        toolParameters: initialData?.toolParameters || {},
    });
    const [availableTools, setAvailableTools] = useState<Tool[]>([]);

    const apiClient = generateClient();

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [kbResult, toolsResult] = await Promise.all([
                    apiClient.graphql({ query: listKnowledgeBasesQuery }),
                    apiClient.graphql({ query: listAvailableToolsQuery }),
                ]);

                setKnowledgeBases(kbResult.data!.listKnowledgeBases);

                if (toolsResult.data?.listAvailableTools) {
                    setAvailableTools(toolsResult.data.listAvailableTools);
                }
            } catch (error) {
                console.error("Failed to fetch data:", error);
            }
        };
        fetchData();
    }, []);

    const addTool = (toolName: string | undefined) => {
        if (!toolName) return;
        // TODO - ! the following must match content of RETRIEVE_FROM_KB_PREFIX
        if (toolName === "retrieve_from_kb") {
            return;
        }

        const selectedTool = availableTools.find((t) => t.name === toolName);
        const newTool: AgentTool = {
            name: toolName,
            invokeSubAgent: selectedTool?.invokesSubAgent || false,
        };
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

    const addKnowledgeBase = (kbId: string | undefined) => {
        if (!kbId) return;
        const toolName = `retrieve_from_kb_${kbId}`;
        const newTool: AgentTool = { name: toolName, invokeSubAgent: false };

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

    const availableKnowledgeBases = knowledgeBases
        .filter((kb) => !config.tools.some((tool) => tool.name === `retrieve_from_kb_${kb.id}`))
        .map((kb: KnowledgeBase) => ({
            label: kb.description ? kb.description : kb.name,
            value: kb.id,
        }));

    const availableToolsOptions = availableTools
        .filter((tool) => !config.tools.some((t) => t.name === tool.name))
        .map((tool) => ({
            label: `[${tool.name}] ${tool.description}`,
            value: tool.name,
        }));

    const steps = [
        {
            title: "Basic Configuration",
            content: (
                <Container header={<Header variant="h2">Agent Instructions</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField
                            label="Agent Name"
                            description="Enter a unique name for your agent"
                            errorText={
                                config.agentName.trim() === "" ? "Agent name is required" : ""
                            }
                        >
                            <Input
                                value={config.agentName}
                                onChange={({ detail }) =>
                                    setConfig((prev) => ({ ...prev, agentName: detail.value }))
                                }
                                placeholder="Enter agent name..."
                                invalid={config.agentName.trim() === ""}
                            />
                        </FormField>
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
                        <FormField label="Available Tools">
                            <Select
                                placeholder={
                                    availableToolsOptions.length === 0
                                        ? "No additional tools available"
                                        : "Select a tool to add"
                                }
                                options={availableToolsOptions}
                                disabled={availableToolsOptions.length === 0}
                                onChange={({ detail }) => {
                                    if (detail.selectedOption) {
                                        addTool(detail.selectedOption.value);
                                    }
                                }}
                                selectedOption={null}
                            />
                        </FormField>

                        <Container header={<Header variant="h3">Selected Tools</Header>}>
                            <SpaceBetween direction="vertical" size="m">
                                {config.tools.filter(
                                    (tool) => !tool.name.startsWith("retrieve_from_kb_"),
                                ).length === 0 ? (
                                    <Alert type="info">No tools selected yet</Alert>
                                ) : (
                                    config.tools
                                        .filter(
                                            (tool) => !tool.name.startsWith("retrieve_from_kb_"),
                                        )
                                        .map((tool, index) => (
                                            <Container
                                                key={index}
                                                header={<Header variant="h3">{tool.name}</Header>}
                                            >
                                                <Button
                                                    variant="link"
                                                    onClick={() => removeTool(tool.name)}
                                                >
                                                    Remove Tool
                                                </Button>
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
            title: "Knowledge Bases",
            content: (
                <Container header={<Header variant="h2">Configure Knowledge Bases</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField label="Available Knowledge Bases">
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

                        <Container header={<Header variant="h3">Selected Knowledge Bases</Header>}>
                            <SpaceBetween direction="vertical" size="m">
                                {config.tools.filter((tool) =>
                                    tool.name.startsWith("retrieve_from_kb_"),
                                ).length === 0 ? (
                                    <Alert type="info">No knowledge bases selected yet</Alert>
                                ) : (
                                    config.tools
                                        .filter((tool) => tool.name.startsWith("retrieve_from_kb_"))
                                        .map((tool, index) => (
                                            <Container
                                                key={index}
                                                header={<Header variant="h3">{tool.name}</Header>}
                                            >
                                                <SpaceBetween direction="vertical" size="s">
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

                                                    <Button
                                                        variant="link"
                                                        onClick={() => removeTool(tool.name)}
                                                    >
                                                        Remove Knowledge Base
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
