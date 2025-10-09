// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";
import { useContext, useEffect, useState } from "react";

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
import { KnowledgeBase, Tool } from "../../API";
import { AppContext } from "../../common/app-context";
import {
    listAvailableTools as listAvailableToolsQuery,
    listKnowledgeBases as listKnowledgeBasesQuery,
} from "../../graphql/queries";
import { AgentCoreRuntimeConfiguration } from "./types";

interface AgentCoreRuntimeCreatorWizardProps {
    onSubmit: (config: AgentCoreRuntimeConfiguration) => void;
    onCancel: () => void;
    initialData?: Partial<AgentCoreRuntimeConfiguration>;
}

export default function AgentCoreRuntimeCreatorWizard({
    onSubmit,
    onCancel,
    initialData,
}: AgentCoreRuntimeCreatorWizardProps) {
    const appConfig = useContext(AppContext);

    // ----------------------------------------- //
    //                  States
    // ----------------------------------------- //
    const [activeStepIndex, setActiveStepIndex] = useState(0);

    const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);

    const [config, setConfig] = useState<AgentCoreRuntimeConfiguration>({
        agentName: initialData?.agentName || "",
        instructions: initialData?.instructions || "",
        tools: initialData?.tools || [],
        toolParameters: initialData?.toolParameters || {},
        conversationManager: initialData?.conversationManager || "sliding_window",
        modelInferenceParameters: initialData?.modelInferenceParameters || {
            modelId: "",
            parameters: {
                temperature: 0.2,
                maxTokens: 3000,
                topP: 0.999,
            },
        },
    });

    const [availableTools, setAvailableTools] = useState<Tool[]>([]);

    // TODO add a state with available agent core endpoints

    // Which LLM to use
    const [modelOptions, setModelOptions] = useState<{ label: string; value: string }[]>([]);

    // Map endpoint to the Qualifier
    const [endpointQualifiers, setEndpointQualifiers] = useState<Record<string, string>>({});

    const conversationManagerOptions = [
        { label: "Sliding Window", value: "sliding_window" },
        { label: "Summarizing", value: "summarizing" },
        { label: "None", value: "null" },
    ];

    // ----------------------------------------- //
    //                  Clients
    // ----------------------------------------- //
    const apiClient = generateClient();

    // ----------------------------------------- //
    //                  Effects
    // ----------------------------------------- //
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

                // TODO - fetch agent core endpoints
            } catch (error) {
                console.error("Failed to fetch data:", error);
            }
        };
        fetchData();
    }, []);

    useEffect(() => {
        if (appConfig && appConfig.aws_bedrock_supported_models) {
            const models = Object.entries(appConfig.aws_bedrock_supported_models).map(
                ([label, value]) => {
                    const modelValue = value.replace(
                        "[REGION-PREFIX]",
                        appConfig.aws_project_region.split("-")[0],
                    );
                    return { label, value: modelValue };
                },
            );
            setModelOptions(models);

            // Set default to Claude 3.5 Sonnet if available and no model is already set
            if (!config.modelInferenceParameters.modelId) {
                const sonnetModel = models.find(
                    (model) =>
                        model.label.toLowerCase().includes("claude") &&
                        model.label.toLowerCase().includes("sonnet") &&
                        model.label.toLowerCase().includes("3.5"),
                );
                if (sonnetModel) {
                    setConfig((prev) => ({
                        ...prev,
                        modelInferenceParameters: {
                            ...prev.modelInferenceParameters,
                            modelId: sonnetModel.value,
                        },
                    }));
                }
            }
        }
    }, [appConfig, config.modelInferenceParameters.modelId]);

    // ----------------------------------------- //
    //                  Functions
    // ----------------------------------------- //
    const addTool = (toolName: string | undefined) => {
        if (!toolName) return;

        // TODO - ! the following must match content of RETRIEVE_FROM_KB_PREFIX
        if (toolName === "retrieve_from_kb") {
            return;
        }

        const selectedTool = availableTools.find((t) => t.name === toolName);

        // Use original name for the tool, but we'll rename it when agent is selected

        const initialParams = selectedTool?.invokesSubAgent
            ? { agentName: "", qualifier: "DEFAULT", role: "" }
            : {};

        setConfig((prev) => ({
            ...prev,
            tools: [...prev.tools, toolName],
            toolParameters: {
                ...prev.toolParameters,
                [toolName]: initialParams,
            },
        }));
    };

    const removeTool = (toolName: string) => {
        setConfig((prev) => {
            const newToolParameters = { ...prev.toolParameters };
            delete newToolParameters[toolName];

            return {
                ...prev,
                tools: prev.tools.filter((tool) => tool !== toolName),
                toolParameters: newToolParameters,
            };
        });
    };

    const addKnowledgeBase = (kbId: string | undefined) => {
        if (!kbId) return;
        const toolName = `retrieve_from_kb_${kbId}`;

        setConfig((prev) => ({
            ...prev,
            tools: [...prev.tools, toolName],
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

    // TODO - implement a function that fetches the endpoint qualifiers

    const isStepValid = (stepIndex: number) => {
        if (stepIndex === 0) {
            return config.instructions.trim() !== "";
        }
        // if (stepIndex === 2) {
        //     // Check if all invoke_sub_agent tools have an agent selected
        //     return !config.tools.some(
        //         (tool) => tool.invokesSubAgent && !config.toolParameters[tool.name]?.agentName,
        //     );
        // }
        return true;
    };

    // ----------------------------------------- //
    //                  Steps
    // ----------------------------------------- //

    const availableKnowledgeBases = knowledgeBases
        .filter((kb) => !config.tools.some((tool) => tool === `retrieve_from_kb_${kb.id}`))
        .map((kb: KnowledgeBase) => ({
            label: kb.description ? kb.description : kb.name,
            value: kb.id,
        }));

    const availableToolsOptions = availableTools
        .filter((tool) => !config.tools.some((t) => t === tool.name))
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

                        <FormField label="Conversation Manager">
                            <Select
                                selectedOption={
                                    conversationManagerOptions.find(
                                        (opt) => opt.value === config.conversationManager,
                                    ) || null
                                }
                                onChange={({ detail }) =>
                                    setConfig((prev) => ({
                                        ...prev,
                                        conversationManager: (detail.selectedOption?.value ||
                                            "sliding_window") as
                                            | "null"
                                            | "sliding_window"
                                            | "summarizing",
                                    }))
                                }
                                options={conversationManagerOptions}
                            />
                        </FormField>
                    </SpaceBetween>
                </Container>
            ),
        },
        {
            title: "Inference Configuration",
            content: (
                <Container header={<Header variant="h2">Model & Parameters</Header>}>
                    <SpaceBetween direction="vertical" size="l">
                        <FormField label="Model">
                            <Select
                                selectedOption={
                                    modelOptions.find(
                                        (opt) =>
                                            opt.value === config.modelInferenceParameters.modelId,
                                    ) || null
                                }
                                onChange={({ detail }) =>
                                    setConfig((prev) => ({
                                        ...prev,
                                        modelInferenceParameters: {
                                            ...prev.modelInferenceParameters,
                                            modelId: detail.selectedOption?.value || "",
                                        },
                                    }))
                                }
                                options={modelOptions}
                            />
                        </FormField>
                        <FormField label="Temperature" description="Value between 0 and 1">
                            <Input
                                value={config.modelInferenceParameters.parameters.temperature.toString()}
                                onChange={({ detail }) => {
                                    const value = parseFloat(detail.value) || 0;
                                    if (value >= 0 && value <= 1) {
                                        setConfig((prev) => ({
                                            ...prev,
                                            modelInferenceParameters: {
                                                ...prev.modelInferenceParameters,
                                                parameters: {
                                                    ...prev.modelInferenceParameters.parameters,
                                                    temperature: value,
                                                },
                                            },
                                        }));
                                    }
                                }}
                                type="number"
                                inputMode="decimal"
                                step={0.05}
                            />
                        </FormField>
                        <FormField label="Max Tokens" description="Value between 100 and 4000">
                            <Input
                                value={config.modelInferenceParameters.parameters.maxTokens.toString()}
                                onChange={({ detail }) => {
                                    const value = parseInt(detail.value) || 100;
                                    if (value >= 100 && value <= 4000) {
                                        setConfig((prev) => ({
                                            ...prev,
                                            modelInferenceParameters: {
                                                ...prev.modelInferenceParameters,
                                                parameters: {
                                                    ...prev.modelInferenceParameters.parameters,
                                                    maxTokens: value,
                                                },
                                            },
                                        }));
                                    }
                                }}
                                type="number"
                                step={100}
                            />
                        </FormField>
                        <FormField label="Top P" description="Value between 0 and 1">
                            <Input
                                value={config.modelInferenceParameters.parameters.topP.toString()}
                                onChange={({ detail }) => {
                                    const value = parseFloat(detail.value) || 0;
                                    if (value >= 0 && value <= 1) {
                                        setConfig((prev) => ({
                                            ...prev,
                                            modelInferenceParameters: {
                                                ...prev.modelInferenceParameters,
                                                parameters: {
                                                    ...prev.modelInferenceParameters.parameters,
                                                    topP: value,
                                                },
                                            },
                                        }));
                                    }
                                }}
                                type="number"
                                inputMode="decimal"
                                step={0.001}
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
                                    (tool) => !tool.startsWith("retrieve_from_kb_"),
                                ).length === 0 ? (
                                    <Alert type="info">No tools selected yet</Alert>
                                ) : (
                                    config.tools
                                        .filter((tool) => !tool.startsWith("retrieve_from_kb_"))
                                        .map((tool, index) => (
                                            <Container
                                                key={index}
                                                header={
                                                    <Header
                                                        variant="h3"
                                                        actions={
                                                            <Button
                                                                variant="icon"
                                                                iconName="close"
                                                                onClick={() => removeTool(tool)}
                                                            />
                                                        }
                                                    >
                                                        {tool}
                                                    </Header>
                                                }
                                            >
                                                {/* <SpaceBetween direction="vertical" size="s">
                                                    {tool.startsWith("invoke_subagent_") && (
                                                        <>
                                                            <FormField
                                                                label="Agent Name"
                                                                description="Select the sub-agent to invoke"
                                                                errorText={
                                                                    tool.startsWith(
                                                                        "invoke_subagent_",
                                                                    ) &&
                                                                    !config.toolParameters[tool]
                                                                        ?.agentName
                                                                        ? "Agent name is required"
                                                                        : ""
                                                                }
                                                            >
                                                                <Select
                                                                    placeholder={
                                                                        availableAgents
                                                                            .filter(
                                                                                (agent) =>
                                                                                    agent.agentName !==
                                                                                    config.agentName,
                                                                            )
                                                                            .filter(
                                                                                (agent) =>
                                                                                    !Object.values(
                                                                                        config.toolParameters,
                                                                                    ).some(
                                                                                        (params) =>
                                                                                            params.agentName ===
                                                                                            agent.agentName,
                                                                                    ),
                                                                            ).length === 0
                                                                            ? "No agents available to be attached, please create a new one or remove this tool"
                                                                            : "Select an agent..."
                                                                    }
                                                                    disabled={
                                                                        availableAgents
                                                                            .filter(
                                                                                (agent) =>
                                                                                    agent.agentName !==
                                                                                    config.agentName,
                                                                            )
                                                                            .filter(
                                                                                (agent) =>
                                                                                    !Object.values(
                                                                                        config.toolParameters,
                                                                                    ).some(
                                                                                        (params) =>
                                                                                            params.agentName ===
                                                                                            agent.agentName,
                                                                                    ),
                                                                            ).length === 0
                                                                    }
                                                                    options={availableAgents
                                                                        .filter(
                                                                            (agent) =>
                                                                                agent.agentName !==
                                                                                config.agentName,
                                                                        )
                                                                        .filter(
                                                                            (agent) =>
                                                                                !Object.values(
                                                                                    config.toolParameters,
                                                                                ).some(
                                                                                    (params) =>
                                                                                        params.agentName ===
                                                                                        agent.agentName,
                                                                                ),
                                                                        )
                                                                        .map((agent) => ({
                                                                            label: agent.agentName,
                                                                            value: agent.agentName,
                                                                        }))}
                                                                    selectedOption={
                                                                        config.toolParameters[
                                                                            tool.name
                                                                        ]?.agentName
                                                                            ? {
                                                                                  label: config
                                                                                      .toolParameters[
                                                                                      tool.name
                                                                                  ].agentName,
                                                                                  value: config
                                                                                      .toolParameters[
                                                                                      tool.name
                                                                                  ].agentName,
                                                                              }
                                                                            : null
                                                                    }
                                                                    onChange={({ detail }) => {
                                                                        if (
                                                                            detail.selectedOption
                                                                                ?.value
                                                                        ) {
                                                                            const agentName =
                                                                                detail
                                                                                    .selectedOption
                                                                                    .value;
                                                                            const newToolName = `invoke_subagent_${agentName}`;

                                                                            // Remove old tool and add new one with updated name
                                                                            setConfig((prev) => {
                                                                                const newTools =
                                                                                    prev.tools.map(
                                                                                        (t) =>
                                                                                            t.name ===
                                                                                            tool.name
                                                                                                ? {
                                                                                                      ...t,
                                                                                                      name: newToolName,
                                                                                                  }
                                                                                                : t,
                                                                                    );

                                                                                const newToolParameters =
                                                                                    {
                                                                                        ...prev.toolParameters,
                                                                                    };
                                                                                delete newToolParameters[
                                                                                    tool.name
                                                                                ];
                                                                                newToolParameters[
                                                                                    newToolName
                                                                                ] = {
                                                                                    agentName,
                                                                                    agentVersion: 1,
                                                                                    invokesSubAgent:
                                                                                        true,
                                                                                };

                                                                                return {
                                                                                    ...prev,
                                                                                    tools: newTools,
                                                                                    toolParameters:
                                                                                        newToolParameters,
                                                                                };
                                                                            });

                                                                            fetchAgentVersions(
                                                                                agentName,
                                                                            );
                                                                        }
                                                                    }}
                                                                />
                                                            </FormField>
                                                            {config.toolParameters[tool]
                                                                ?.agentName && (
                                                                <FormField
                                                                    label="Agent Version"
                                                                    description="Select the version of the sub-agent"
                                                                >
                                                                    <Select
                                                                        placeholder="Select a version..."
                                                                        disabled={
                                                                            !config.toolParameters[
                                                                                tool
                                                                            ]?.agentName
                                                                        }
                                                                        options={
                                                                            config.toolParameters[
                                                                                tool
                                                                            ]?.agentName &&
                                                                            agentVersions[
                                                                                config
                                                                                    .toolParameters[
                                                                                    tool.name
                                                                                ].agentName
                                                                            ]
                                                                                ? agentVersions[
                                                                                      config
                                                                                          .toolParameters[
                                                                                          tool.name
                                                                                      ].agentName
                                                                                  ].map(
                                                                                      (
                                                                                          version,
                                                                                      ) => ({
                                                                                          label: version.toString(),
                                                                                          value: version.toString(),
                                                                                      }),
                                                                                  )
                                                                                : []
                                                                        }
                                                                        selectedOption={
                                                                            config.toolParameters[
                                                                                tool.name
                                                                            ]?.agentVersion
                                                                                ? {
                                                                                      label: config.toolParameters[
                                                                                          tool.name
                                                                                      ].agentVersion.toString(),
                                                                                      value: config.toolParameters[
                                                                                          tool.name
                                                                                      ].agentVersion.toString(),
                                                                                  }
                                                                                : null
                                                                        }
                                                                        onChange={({ detail }) => {
                                                                            if (
                                                                                detail
                                                                                    .selectedOption
                                                                                    ?.value
                                                                            ) {
                                                                                updateToolParameter(
                                                                                    tool.name,
                                                                                    "agentVersion",
                                                                                    detail
                                                                                        .selectedOption
                                                                                        .value,
                                                                                );
                                                                            }
                                                                        }}
                                                                    />
                                                                </FormField>
                                                            )}
                                                            {config.toolParameters[tool.name]
                                                                ?.agentName &&
                                                                config.toolParameters[tool.name]
                                                                    ?.agentVersion && (
                                                                    <FormField
                                                                        label="Role"
                                                                        description="Describe the role of this sub-agent for the orchestrator"
                                                                    >
                                                                        <Textarea
                                                                            value={
                                                                                config
                                                                                    .toolParameters[
                                                                                    tool.name
                                                                                ]?.role || ""
                                                                            }
                                                                            onChange={({
                                                                                detail,
                                                                            }) =>
                                                                                updateToolParameter(
                                                                                    tool.name,
                                                                                    "role",
                                                                                    detail.value,
                                                                                )
                                                                            }
                                                                            placeholder="Enter the role of this sub-agent..."
                                                                            rows={8}
                                                                        />
                                                                    </FormField>
                                                                )}
                                                        </>
                                                    )}
                                                </SpaceBetween> */}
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
                                {config.tools.filter((tool) => tool.startsWith("retrieve_from_kb_"))
                                    .length === 0 ? (
                                    <Alert type="info">No knowledge bases selected yet</Alert>
                                ) : (
                                    config.tools
                                        .filter((tool) => tool.startsWith("retrieve_from_kb_"))
                                        .map((tool, index) => (
                                            <Container
                                                key={index}
                                                header={<Header variant="h3">{tool}</Header>}
                                            >
                                                <SpaceBetween direction="vertical" size="s">
                                                    <FormField label="Number of Results">
                                                        <Input
                                                            type="number"
                                                            value={
                                                                config.toolParameters[tool]
                                                                    ?.retrieval_cfg
                                                                    ?.vectorSearchConfiguration
                                                                    ?.numberOfResults || "5"
                                                            }
                                                            onChange={({ detail }) =>
                                                                updateToolParameter(
                                                                    tool,
                                                                    "retrieval_cfg.vectorSearchConfiguration.numberOfResults",
                                                                    detail.value,
                                                                )
                                                            }
                                                        />
                                                    </FormField>

                                                    <Button
                                                        variant="link"
                                                        onClick={() => removeTool(tool)}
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

    return (
        <Modal
            visible={true}
            onDismiss={onCancel}
            header="Create AgentCore Runtime Endpoint"
            size="max"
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
                    submitButton: "Create Endpoint",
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
