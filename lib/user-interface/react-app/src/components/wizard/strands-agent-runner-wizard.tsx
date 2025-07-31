// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import {
    Alert,
    Box,
    Container,
    FormField,
    Header,
    Input,
    Modal,
    Select,
    SpaceBetween,
    Wizard,
} from "@cloudscape-design/components";
import { useContext, useEffect, useState } from "react";
import { StrandsAgent } from "../../API";
import { AppContext } from "../../common/app-context";

import { generateClient } from "aws-amplify/api";
import {
    listStrandAgentVersion as listStrandAgentVersionQuery,
    listStrandsAgents as listStrandsAgentsQuery,
} from "../../graphql/queries";
import { RunStrandsAgentConfiguration } from "./types";

interface RunAgentConfigurationWizardProps {
    onSubmit: (config: RunStrandsAgentConfiguration) => void;
    onCancel: () => void;
    initialData?: Partial<RunStrandsAgentConfiguration>;
}

export default function StrandsAgentRunnerWizard({
    onSubmit,
    onCancel,
    initialData,
}: RunAgentConfigurationWizardProps) {
    const appConfig = useContext(AppContext);

    // States
    const [activeStepIndex, setActiveStepIndex] = useState(0);
    const [config, setConfig] = useState<RunStrandsAgentConfiguration>({
        name: initialData?.name || "",
        value: {
            agentName: initialData?.value?.agentName || "",
            agentVersion: initialData?.value?.agentVersion || 1,
            modelInferenceConfigurations: initialData?.value?.modelInferenceConfigurations || {
                default: {
                    modelId: "",
                    parameters: {
                        temperature: 0.7,
                        maxTokens: 1000,
                        topP: 0.9,
                    },
                },
            },
            conversationManager: initialData?.value?.conversationManager || "sliding_window",
        },
    });
    const [strandAgents, setStrandAgents] = useState<StrandsAgent[]>([]);
    const [isLoadingAgents, setIsLoadingAgents] = useState<boolean>(false);
    const [agentVersions, setAgentVersions] = useState<Number[]>([]);
    const [isLoadingAgentVersions, setIsLoadingAgentVersions] = useState<boolean>(false);

    const [modelOptions, setModelOptions] = useState<{ label: string; value: string }[]>([]);

    const conversationManagerOptions = [
        { label: "Sliding Window", value: "sliding_window" },
        { label: "Summarizing", value: "summarizing" },
        { label: "None", value: "null" },
    ];

    const updateConfig = (path: string, value: any) => {
        setConfig((prev) => {
            const newConfig = { ...prev };
            const keys = path.split(".");
            let current: any = newConfig;

            for (let i = 0; i < keys.length - 1; i++) {
                if (!current[keys[i]]) current[keys[i]] = {};
                current = current[keys[i]];
            }
            current[keys[keys.length - 1]] = value;
            return newConfig;
        });
    };

    // Effects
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

            // Set default to Claude 3.5 Haiku if available and no model is already set
            if (!config.value.modelInferenceConfigurations.default.modelId) {
                const haikuModel = models.find(
                    (model) =>
                        model.label.toLowerCase().includes("claude") &&
                        model.label.toLowerCase().includes("sonnet") &&
                        model.label.toLowerCase().includes("4.0"),
                );
                if (haikuModel) {
                    updateConfig(
                        "value.modelInferenceConfigurations.default.modelId",
                        haikuModel.value,
                    );
                }
            }
        }
    }, [appConfig]);

    useEffect(() => {
        const fetchStrandsAgents = async () => {
            setIsLoadingAgents(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({ query: listStrandsAgentsQuery });
                setStrandAgents(result.data.listStrandsAgents);
            } catch (error) {
                console.error("Failed to fetch Strands Agents:", error);
            } finally {
                setIsLoadingAgents(false);
            }
        };

        fetchStrandsAgents();
    }, [appConfig]);

    // Fetch agent versions when the AgentName changes

    useEffect(() => {
        if (!config.value.agentName) {
            setAgentVersions([]);
            return;
        }

        const fetchAgentVersions = async () => {
            setIsLoadingAgentVersions(true);
            try {
                const apiClient = generateClient();
                const result = await apiClient.graphql({
                    query: listStrandAgentVersionQuery,
                    variables: {
                        agentName: config.value.agentName,
                    },
                });
                setAgentVersions(result.data.listStrandAgentVersion);
            } catch (error) {
                console.error("Failed to fetch Strands Agent Versions:", error);
            } finally {
                setIsLoadingAgentVersions(false);
            }
        };

        fetchAgentVersions();
    }, [config.value.agentName]);

    useEffect(() => {
        if (agentVersions.length > 0) {
            const latestVersion = Math.max(...agentVersions.map((v) => Number(v)));
            updateConfig("value.agentVersion", latestVersion);
        }
    }, [agentVersions]);

    // Steps

    const steps = [
        {
            title: "Agent Configuration",
            content: (
                <Container header={<Header variant="h2">Agent Settings</Header>}>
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
                        <FormField
                            label="Agent Name"
                            description="Select the Strands agent to use"
                            errorText={
                                config.value.agentName.trim() === "" ? "Agent name is required" : ""
                            }
                        >
                            <Select
                                selectedOption={
                                    strandAgents.find(
                                        (agent) => agent.agentName === config.value.agentName,
                                    )
                                        ? {
                                              label: config.value.agentName,
                                              value: config.value.agentName,
                                          }
                                        : null
                                }
                                onChange={({ detail }) => {
                                    updateConfig(
                                        "value.agentName",
                                        detail.selectedOption?.value || "",
                                    );
                                }}
                                options={strandAgents.map((agent) => ({
                                    label: agent.agentName,
                                    value: agent.agentName,
                                }))}
                                placeholder="Choose a Strands agent"
                                statusType={isLoadingAgents ? "loading" : undefined}
                                loadingText="Loading Strands agents..."
                            />
                        </FormField>

                        <FormField
                            label="Agent Version"
                            description="Select the agent version to use"
                        >
                            <Select
                                selectedOption={
                                    agentVersions.find(
                                        (version) => version === config.value.agentVersion,
                                    )
                                        ? {
                                              label: config.value.agentVersion.toString(),
                                              value: config.value.agentVersion.toString(),
                                          }
                                        : null
                                }
                                onChange={({ detail }) => {
                                    updateConfig(
                                        "value.agentVersion",
                                        parseInt(detail.selectedOption?.value || ""),
                                    );
                                }}
                                options={agentVersions.map((version) => ({
                                    label: version.toString(),
                                    value: version.toString(),
                                }))}
                                placeholder="Choose an agent version"
                                disabled={!config.value.agentName}
                                statusType={isLoadingAgentVersions ? "loading" : undefined}
                                loadingText="Loading agent versions..."
                            />
                        </FormField>

                        <FormField label="Conversation Manager">
                            <Select
                                selectedOption={
                                    conversationManagerOptions.find(
                                        (opt) => opt.value === config.value.conversationManager,
                                    ) || null
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "conversationManager",
                                        detail.selectedOption?.value || "",
                                    )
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
                                            opt.value ===
                                            config.value.modelInferenceConfigurations.default
                                                .modelId,
                                    ) || null
                                }
                                onChange={({ detail }) =>
                                    updateConfig(
                                        "value.modelInferenceConfigurations.default.modelId",
                                        detail.selectedOption?.value || "",
                                    )
                                }
                                options={modelOptions}
                            />
                        </FormField>
                        <FormField label="Temperature" description="Value between 0 and 1">
                            <Input
                                value={config.value.modelInferenceConfigurations.default.parameters.temperature.toString()}
                                onChange={({ detail }) => {
                                    const value = parseFloat(detail.value) || 0;
                                    if (value >= 0 && value <= 1) {
                                        updateConfig(
                                            "value.modelInferenceConfigurations.default.parameters.temperature",
                                            value,
                                        );
                                    }
                                }}
                                type="number"
                                inputMode="decimal"
                                step={0.05}
                            />
                        </FormField>
                        <FormField label="Max Tokens" description="Value between 100 and 4000">
                            <Input
                                value={config.value.modelInferenceConfigurations.default.parameters.maxTokens.toString()}
                                onChange={({ detail }) => {
                                    const value = parseInt(detail.value) || 100;
                                    if (value >= 100 && value <= 4000) {
                                        updateConfig(
                                            "value.modelInferenceConfigurations.default.parameters.maxTokens",
                                            value,
                                        );
                                    }
                                }}
                                type="number"
                                step={100}
                            />
                        </FormField>
                        <FormField label="Top P" description="Value between 0 and 1">
                            <Input
                                value={config.value.modelInferenceConfigurations.default.parameters.topP.toString()}
                                onChange={({ detail }) => {
                                    const value = parseFloat(detail.value) || 0;
                                    if (value >= 0 && value <= 1) {
                                        updateConfig(
                                            "value.modelInferenceConfigurations.default.parameters.topP",
                                            value,
                                        );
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
            title: "Review",
            content: (
                <Container header={<Header variant="h2">Review Configuration</Header>}>
                    <SpaceBetween direction="vertical" size="m">
                        <Alert type="info" header="Configuration Summary">
                            Review your settings before creating the run agent configuration.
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
            return config.value.agentName.trim() !== "";
        }
        return true;
    };

    return (
        <Modal
            visible={true}
            onDismiss={onCancel}
            header="Create Run Agent Configuration"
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
                    submitButton: "Create Configuration",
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
