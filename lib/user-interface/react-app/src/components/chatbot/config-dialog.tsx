/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import React from "react";
import {
    Box,
    Button,
    Form,
    FormField,
    Input,
    Modal,
    Select,
    SelectProps,
    SpaceBetween,
} from "@cloudscape-design/components";
import { Dispatch } from "react";
import { ChatBotConfiguration } from "./types";
import { useForm } from "../../common/hooks/use-form";
import { StorageHelper } from "../../common/helpers/storage-helper";

export interface ConfigDialogProps {
    sessionId: string;
    visible: boolean;
    setVisible: (visible: boolean) => void;
    configuration: ChatBotConfiguration;
    setConfiguration: Dispatch<React.SetStateAction<ChatBotConfiguration>>;
}

interface ChatConfigDialogData {
    maxTokens: number;
    temperature: number;
    modelId: string;
}

/**
 * ConfigDialog Component
 *
 * This component renders a modal dialog for configuring chatbot settings.
 * It uses the useForm hook for form state management and validation.
 *
 * @param props {ConfigDialogProps} - The component's props
 * @returns {JSX.Element} A Modal component containing the configuration form
 */
export default function ConfigDialog(props: ConfigDialogProps) {
    const { data, onChange, errors, validate } = useForm<ChatConfigDialogData>({
        initialValue: () => {
            const retValue = {
                maxTokens: props.configuration.maxTokens,
                temperature: props.configuration.temperature,
                modelId: props.configuration.modelId,
            };
            return retValue;
        },
        validate: (form) => {
            const errors: Record<string, string | string[]> = {};

            if (form.temperature < 0 || form.temperature > 1.0) {
                errors.temperature = "Temperature must be between 0 and 1.0";
            }
            if (form.maxTokens < 0 || form.temperature > 4000) {
                errors.temperature = "Temperature must be between 0 and 4000";
            }

            return errors;
        },
    });
    const [selectedOption, setSelectedOption] =
        React.useState<SelectProps.Option>({
            label: props.configuration.modelId,
            value: props.configuration.modelId,
        });

    const saveConfig = () => {
        if (!validate()) return;

        props.setConfiguration({
            temperature: data.temperature,
            modelId: data.modelId,
            maxTokens: data.maxTokens,
        });

        props.setVisible(false);
    };

    const cancelChanges = () => {
        onChange({
            ...props.configuration,
            temperature: props.configuration.temperature,
            maxTokens: props.configuration.maxTokens,
            modelId: props.configuration.modelId,
        });

        props.setVisible(false);
    };

    return (
        <Modal
            onDismiss={() => props.setVisible(false)}
            visible={props.visible}
            footer={
                <Box float="right">
                    <SpaceBetween
                        direction="horizontal"
                        size="xs"
                        alignItems="center"
                    >
                        <Button variant="link" onClick={cancelChanges}>
                            Cancel
                        </Button>
                        <Button variant="primary" onClick={saveConfig}>
                            Save changes
                        </Button>
                    </SpaceBetween>
                </Box>
            }
            header="Configuration"
        >
            <Form>
                <SpaceBetween size="m">
                    <FormField label="Session Id">{props.sessionId}</FormField>
                    <FormField
                        label="Max Tokens"
                        errorText={errors.maxTokens}
                        description="This is the maximum number of tokens that the LLM generates. The higher the number, the longer the response. This is strictly related to the target model."
                    >
                        <Input
                            type="number"
                            step={100}
                            value={data.maxTokens.toString()}
                            onChange={({ detail: { value } }) => {
                                StorageHelper.setMaxTokens(value);
                                onChange({ maxTokens: parseInt(value) });
                            }}
                        />
                    </FormField>
                    <FormField
                        label="Temperature"
                        errorText={errors.temperature}
                        description="The amount of randomness injected into the response. Use a value closer to 0 for consistent results, and a value closer to 1 for increased creativity."
                    >
                        <Input
                            type="number"
                            step={0.05}
                            value={data.temperature.toFixed(2)}
                            onChange={({ detail: { value } }) => {
                                let floatVal = parseFloat(value);
                                floatVal = Math.min(
                                    1.0,
                                    Math.max(0.0, floatVal)
                                );
                                StorageHelper.setTemperature(value);

                                onChange({ temperature: floatVal });
                            }}
                        />
                    </FormField>
                    <FormField
                        label="Model"
                        description="Identifier of LLM model."
                    >
                        <Select
                            selectedOption={selectedOption}
                            onChange={({ detail }) => {
                                setSelectedOption(detail.selectedOption);
                                data.modelId = detail.selectedOption.value!;
                                if (detail.selectedOption?.value) {
                                    StorageHelper.setSelectedLLM(
                                        detail.selectedOption.value!
                                    );
                                }
                            }}
                            options={[
                                {
                                    label: "Anthropic Models",
                                    options: [
                                        {
                                            label: "Claude Haiku 3",
                                            value: "anthropic.claude-3-haiku-20240307-v1:0",
                                        },
                                        {
                                            label: "Claude Sonnet 3",
                                            value: "anthropic.claude-3-sonnet-20240229-v1:0",
                                        },
                                    ],
                                },
                                {
                                    label: "Amazon Models",
                                    options: [
                                        {
                                            label: "Nova Micro",
                                            value: "amazon.nova-micro-v1:0",
                                        },
                                        {
                                            label: "Nova Lite",
                                            value: "amazon.nova-lite-v1:0",
                                        },
                                        {
                                            label: "Nova Pro",
                                            value: "amazon.nova-pro-v1:0",
                                        },
                                    ],
                                },
                            ]}
                        ></Select>
                    </FormField>
                </SpaceBetween>
            </Form>
        </Modal>
    );
}
