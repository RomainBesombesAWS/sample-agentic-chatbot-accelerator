/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { Alert, Button, FormField, Select, SpaceBetween } from "@cloudscape-design/components";
import PromptInput from "@cloudscape-design/components/prompt-input";
import { generateClient } from "aws-amplify/api";
import { Dispatch, SetStateAction, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReadyState } from "react-use-websocket";

import { useTranslation } from "react-i18next";
import { Utils } from "../../common/utils";
import { sendQuery } from "../../graphql/mutations";
import {
    checkOnSyncInProgress as checkOnSyncInProgressQuery,
    getFavoriteConfiguration as getFavoriteConfigurationQuery,
    listConfigurations,
} from "../../graphql/queries";
import { receiveMessages } from "../../graphql/subscriptions";

import {
    ChatBotAction,
    ChatBotHeartbeatRequest,
    ChatBotHistoryItem,
    ChatBotMessageResponse,
    ChatBotMessageType,
    ChatbotMode,
    ChatBotRunRequest,
    ChatInputState,
    Framework,
    GroupedInferenceConfiguration,
    InferenceConfiguration,
    IngestionJobStatus,
    LLMToken,
} from "./types";
import { updateMessageHistoryRef } from "./utils";

import { ExecutionMode } from "../admin/configure/types";
import PredefinedQuestions from "./predefined-questions";
import SpeechToText from "./speech-to-text";

/**
 * Interface representing the props for the ChatInputPanel component
 *
 * @interface ChatInputPanelProps
 * @property {boolean} running - Flag indicating if the chat is currently processing a request
 * @property {Dispatch<SetStateAction<boolean>>} setRunning - Function to update the running state
 * @property {Object} session - Object containing session information
 * @property {string} session.id - Unique identifier for the chat session
 * @property {boolean} session.loading - Flag indicating if the session is loading
 * @property {ChatBotHistoryItem[]} messageHistory - Array containing the chat conversation history
 * @property {Function} setMessageHistory - Function to update the message history
 * @property {InferenceConfiguration | null} configuration - Configuration settings for inference
 * @property {Dispatch<SetStateAction<InferenceConfiguration | null>>} setConfiguration - Function to update the configuration
 * @property {Function} [setInitErrorMessage] - Optional function to set initialization error messages
 * @property {void} [handleNewChat] - Handles new Chat
 */
export interface ChatInputPanelProps {
    running: boolean;
    setRunning: Dispatch<SetStateAction<boolean>>;
    session: { id: string; loading: boolean };
    messageHistory: ChatBotHistoryItem[];
    setMessageHistory: (history: ChatBotHistoryItem[]) => void;
    configuration: InferenceConfiguration | null;
    setConfiguration: Dispatch<SetStateAction<InferenceConfiguration | null>>;
    setInitErrorMessage?: (error?: string) => void;
    handleNewChat: () => void;
}

export abstract class ChatScrollState {
    static userHasScrolled = false;
    static skipNextScrollEvent = false;
    static skipNextHistoryUpdate = false;
}

/**
 * ChatInputPanel Component
 *
 * This component represents the input panel for a chat interface in a React application.
 * It manages the state of the chat input, handles message sending, and subscribes to
 * real-time updates from an AppSync GraphQL API.
 *
 * Props:
 * @param {ChatInputPanelProps} props - The properties passed to the component
 *
 * State:
 * - value: The current input value
 * - selectedModel: The currently selected AI model
 * - selectedModelMetadata: Metadata for the selected model
 * - modelStatus: Status of model loading ('loading', 'finished', 'error')
 * - configDialogVisible: Visibility state of the configuration dialog
 * - readyState: The current state of the WebSocket connection
 *
 * Key Features:
 * 1. Real-time message subscription using AppSync GraphQL API
 * 2. Handling of different types of incoming messages (heartbeat, final response, error)
 * 3. Model initialization and data fetching
 * 4. Scroll management for the chat interface
 * 5. Message sending functionality
 */
export default function ChatInputPanel(props: ChatInputPanelProps) {
    const { t } = useTranslation("LOGOS");

    const [state, setState] = useState<ChatInputState>({
        value: "",
    });
    const [readyState, setReadyState] = useState<ReadyState>(ReadyState.UNINSTANTIATED);
    const [options, setOptions] = useState<GroupedInferenceConfiguration[]>([]);
    const [ingestionStatus, setIngestionStatus] = useState<IngestionJobStatus>(
        IngestionJobStatus.Checking,
    );
    const [configLoading, setConfigLoading] = useState(true);

    const messageHistoryRef = useRef<ChatBotHistoryItem[]>([]);

    const client = generateClient();

    useEffect(() => {
        messageHistoryRef.current = props.messageHistory;
        props.setConfiguration(props.configuration);
    }, [props.messageHistory]);

    /*  sets up a subscription to receive messages from an AppSync GraphQL API
        When a message comes in, the code decides what to do with it
            whether to just acknowledge it (like a heartbeat),
            add it to a conversation history,
            or mark the conversation as finished.
    */
    useEffect(() => {
        async function subscribe() {
            console.log("Subscribing to AppSync");
            const messageTokens: { [key: string]: LLMToken[] } = {};
            setReadyState(ReadyState.CONNECTING);

            const sub = await client
                .graphql({
                    query: receiveMessages,
                    variables: {
                        sessionId: props.session.id,
                    },
                    authMode: "userPool",
                })
                .subscribe({
                    next: (message) => {
                        const data = message.data!.receiveMessages?.data;
                        if (data !== undefined && data !== null) {
                            const response: ChatBotMessageResponse = JSON.parse(data);
                            console.log("message data: ", response.data);
                            if (response.action === ChatBotAction.Heartbeat) {
                                console.log("Heartbeat pong!");
                                return;
                            }

                            updateMessageHistoryRef(
                                props.session.id,
                                messageHistoryRef.current,
                                response,
                                messageTokens,
                            );

                            if (
                                response.action === ChatBotAction.FinalResponse ||
                                response.action === ChatBotAction.Error
                            ) {
                                console.log("Final message received");
                                props.setRunning(false);
                            }
                            props.setMessageHistory([...messageHistoryRef.current]);
                        }
                    },
                    error: (error) => console.warn(error),
                });
            return sub;
        }

        const sub = subscribe();

        sub.then(() => {
            setReadyState(ReadyState.OPEN);
            console.log(`Subscribed to session ${props.session.id}`);
        }).catch((err) => {
            console.log(err);
            setReadyState(ReadyState.CLOSED);
        });

        return () => {
            sub.then((s) => {
                console.log(`Unsubscribing from ${props.session.id}`);
                s.unsubscribe();
            }).catch((err) => console.log(err));
        };
    }, [props.session.id]);

    // Send heartbeat only when configuration is selected or changes
    useEffect(() => {
        if (!props.configuration || readyState !== ReadyState.OPEN) return;

        const request: ChatBotHeartbeatRequest = {
            action: ChatBotAction.Heartbeat,
            framework:
                props.configuration.mode === ChatbotMode.StrandsAgent
                    ? Framework.STRANDS
                    : Framework.BEDROCK_MANAGED,
            data: {
                sessionId: props.session.id,
            },
        };

        client
            .graphql({
                query: sendQuery,
                variables: {
                    data: JSON.stringify(request),
                },
            })
            .then((x) => console.log("Heartbeat sent", x))
            .catch((err) => console.log(Utils.getErrorMessage(err)));
    }, [props.configuration, readyState]);

    /* handles window scroll events */
    useEffect(() => {
        const onWindowScroll = () => {
            if (ChatScrollState.skipNextScrollEvent) {
                ChatScrollState.skipNextScrollEvent = false;
                return;
            }

            const isScrollToTheEnd =
                Math.abs(
                    window.innerHeight + window.scrollY - document.documentElement.scrollHeight,
                ) <= 10;

            if (!isScrollToTheEnd) {
                ChatScrollState.userHasScrolled = true;
            } else {
                ChatScrollState.userHasScrolled = false;
            }
        };

        window.addEventListener("scroll", onWindowScroll);

        return () => {
            window.removeEventListener("scroll", onWindowScroll);
        };
    }, []);

    useEffect(() => {
        if (
            props.configuration ||
            props.messageHistory.length > 0 ||
            configLoading ||
            options.length === 0
        )
            return;

        const initializeFavoriteConfig = async () => {
            try {
                const result = await client.graphql({
                    query: getFavoriteConfigurationQuery,
                });

                if (result.data?.getFavoriteConfiguration) {
                    const favoriteConfigId = result.data.getFavoriteConfiguration;

                    // Find the favorite configuration in the loaded options
                    for (const group of options) {
                        const favoriteConfig = group.options.find(
                            (config) => config.label === favoriteConfigId,
                        );
                        if (favoriteConfig) {
                            props.setConfiguration(favoriteConfig);
                            break;
                        }
                    }
                }
            } catch (error) {
                console.log("Error fetching favorite configuration:", error);
            }
        };

        initializeFavoriteConfig();
    }, [props.configuration, props.messageHistory.length, configLoading, options]);

    /* manages scrolling behavior in a chat interface */
    useLayoutEffect(() => {
        if (ChatScrollState.skipNextHistoryUpdate) {
            ChatScrollState.skipNextHistoryUpdate = false;
            return;
        }

        if (!ChatScrollState.userHasScrolled && props.messageHistory.length > 0) {
            ChatScrollState.skipNextScrollEvent = true;
            window.scrollTo({
                top: document.documentElement.scrollHeight + 1000,
                behavior: "instant",
            });
        }
    }, [props.messageHistory]);

    /* Generate messageId */
    const generateMessageId = (messageNumber: number): string => {
        // Generate a UUID using the crypto API
        const uuid = crypto.randomUUID();

        // Combine message number with UUID
        return `msg-${messageNumber}-${uuid}`;
    };

    /* Responsible for sending a message in the chat application */
    const handleSendMessage = async (value: string): Promise<void> => {
        if (props.running) return;
        if (readyState !== ReadyState.OPEN) return;
        ChatScrollState.userHasScrolled = false;

        const message_id = generateMessageId(messageHistoryRef.current.length);

        console.info("Mode = ", props.configuration?.mode);

        const request: ChatBotRunRequest = {
            action: ChatBotAction.Run,
            framework:
                props.configuration?.mode === ChatbotMode.StrandsAgent
                    ? Framework.STRANDS
                    : Framework.BEDROCK_MANAGED,
            data: {
                text: value,
                sessionId: props.session.id,
                messageId: message_id,
                inferenceConfig: props.configuration?.value,
                inferenceConfigName: props.configuration?.label,
                mode: props.configuration?.mode,
            },
        };

        console.log(request);
        setState((state) => ({
            ...state,
            value: "",
        }));

        props.setRunning(true);
        messageHistoryRef.current = [
            ...messageHistoryRef.current,
            {
                type: ChatBotMessageType.Human,
                messageId: message_id,
                content: value,
            },
            {
                type: ChatBotMessageType.AI,
                messageId: message_id,
                content: "",
            },
        ];
        props.setMessageHistory(messageHistoryRef.current);

        try {
            await client.graphql({
                query: sendQuery,
                variables: {
                    data: JSON.stringify(request),
                },
            });
        } catch (err) {
            console.log(Utils.getErrorMessage(err));
            props.setRunning(false);
            messageHistoryRef.current[messageHistoryRef.current.length - 1].content =
                "**Error**, Unable to process the request: " + Utils.getErrorMessage(err);
            props.setMessageHistory(messageHistoryRef.current);
        }
    };

    const fetchConfigurations = async () => {
        try {
            const response = await client.graphql({
                query: listConfigurations,
            });
            return response.data.listConfigurations;
        } catch (error) {
            console.error("Error fetching configurations:", error);
            return [];
        }
    };

    useEffect(() => {
        const loadOptions = async () => {
            setConfigLoading(true);
            const configurations = await fetchConfigurations();
            console.log(configurations);

            const kbConfigs = configurations.filter(
                (config) => config.executionMode === ExecutionMode.BEDROCK_KB,
            );
            const bedrockAgentConfigs = configurations.filter(
                (config) => config.executionMode === ExecutionMode.BEDROCK_AGENT,
            );
            const strandsAgentConfig = configurations.filter(
                (config) => config.executionMode === ExecutionMode.STRANDS_AGENT,
            );

            setOptions([
                {
                    label: "Bedrock Knowledge Base Configurations",
                    options: kbConfigs.map((config) => ({
                        label: config.id,
                        value: config.value,
                        mode: ChatbotMode.KnowledgeBase,
                    })),
                },
                {
                    label: "Bedrock Agent Configurations",
                    options: bedrockAgentConfigs.map((config) => ({
                        label: config.id,
                        value: config.value,
                        mode: ChatbotMode.BedrockAgent,
                    })),
                },
                {
                    label: "Strands Agent Configurations",
                    options: strandsAgentConfig.map((config) => ({
                        label: config.id,
                        value: config.value,
                        mode: ChatbotMode.StrandsAgent,
                    })),
                },
            ]);
            setConfigLoading(false);
        };
        loadOptions();
    }, []);

    const stt = (transcript: string): void => {
        setState((state) => ({
            ...state,
            value: `${state.value} ${transcript}`.trim(),
        }));
    };

    // Verify that for selected configuration the KB is the middle of a sync
    const pollForSyncStatus = async (
        selectedConfiguration: InferenceConfiguration,
    ): Promise<void> => {
        const POLLING_INTERVAL = 3000;
        const TIMEOUT = 10 * 60 * 1000;
        const startTime = Date.now();

        setIngestionStatus(IngestionJobStatus.Checking);

        while (true) {
            try {
                const configValues = JSON.parse(selectedConfiguration.value);
                let knowledgeBaseIds: string[] = [];
                if (selectedConfiguration.mode === ChatbotMode.KnowledgeBase) {
                    knowledgeBaseIds.push(configValues.knowledgeBaseId);
                } else if (selectedConfiguration.mode === ChatbotMode.BedrockAgent) {
                    configValues.knowledgeBaseConfigurations.map((kbConfig: any) =>
                        knowledgeBaseIds.push(kbConfig.knowledgeBaseId),
                    );
                } else if (selectedConfiguration.mode === ChatbotMode.StrandsAgent) {
                    // STRANDS agents may not need KB sync checking, set ready immediately
                    // TODO check if there is agent has KB
                    setIngestionStatus(IngestionJobStatus.Ready);
                    return;
                } else {
                    throw new Error("Unexpected value: " + selectedConfiguration.mode);
                }

                const results = await Promise.all(
                    knowledgeBaseIds.map((kbId) =>
                        client.graphql({
                            query: checkOnSyncInProgressQuery,
                            variables: { kbId: kbId },
                        }),
                    ),
                );

                const noneInProgress = results.every(
                    (result) => !result.data.checkOnSyncInProgress,
                );
                if (noneInProgress === true) {
                    setIngestionStatus(IngestionJobStatus.Ready);
                    return;
                }

                if (Date.now() - startTime >= TIMEOUT) {
                    throw new Error("Polling timed out");
                }

                setIngestionStatus(IngestionJobStatus.InProgress);
                await new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL));
            } catch (error) {
                console.log(error);
                setIngestionStatus(IngestionJobStatus.Broken);
                throw new Error("This should not happen");
                // todo set sync status to failed
            }
        }
    };
    useEffect(() => {
        if (!props.configuration) return;
        setIngestionStatus(IngestionJobStatus.Checking);
        pollForSyncStatus(props.configuration);
    }, [props.configuration]);

    return (
        <SpaceBetween direction="vertical" size="l">
            <PromptInput
                autoFocus
                onChange={({ detail }) => {
                    setState((state) => ({
                        ...state,
                        value: detail.value,
                    }));
                }}
                spellcheck={true}
                maxRows={6}
                minRows={1}
                onAction={() => {
                    if (state.value.trim() !== "") {
                        handleSendMessage(state.value.trim());
                    }
                }}
                value={state.value}
                actionButtonIconName="send"
                placeholder={"Ask a question"}
                ariaLabel={
                    props.running || props.configuration === null
                        ? "Prompt input - suppressed"
                        : "Prompt input"
                }
                actionButtonAriaLabel={
                    props.running || props.configuration === null
                        ? "Send message button - suppressed"
                        : "Send message"
                }
                disableActionButton={state.value.trim() === ""}
                disabled={
                    props.running ||
                    props.configuration === null ||
                    ingestionStatus !== IngestionJobStatus.Ready
                }
            />

            {/* description="Select the inference configuration for this thread" */}
            {/* <div className={styles.input_controls}> */}
            <SpaceBetween direction="vertical" size="s" alignItems="end">
                <SpaceBetween direction="horizontal" size="s" alignItems="end">
                    {!(
                        props.configuration && ingestionStatus === IngestionJobStatus.InProgress
                    ) && (
                        <>
                            {props.running === false && props.configuration != null && (
                                <PredefinedQuestions handleSendMessage={handleSendMessage} />
                            )}
                            <SpeechToText callback={stt} />
                            <SpaceBetween direction="vertical" size="s" alignItems="start">
                                <Button onClick={props.handleNewChat} iconName={"refresh"}>
                                    {t("CHATBOT.PLAYGROUND.NEW_THREAD_MSG")}
                                </Button>
                            </SpaceBetween>
                            <FormField label={undefined}>
                                <Select
                                    data-locator="select-configuration"
                                    disabled={
                                        props.running ||
                                        props.messageHistory.length > 0 ||
                                        configLoading
                                    }
                                    placeholder={
                                        configLoading
                                            ? "Loading configurations..."
                                            : "Select an inference configuration"
                                    }
                                    filteringType="auto"
                                    selectedOption={props.configuration}
                                    onChange={({ detail }) =>
                                        props.setConfiguration(
                                            detail.selectedOption as InferenceConfiguration,
                                        )
                                    }
                                    options={options}
                                    statusType={configLoading ? "loading" : "finished"}
                                    loadingText="Loading configurations..."
                                    data-testid="configuration-select"
                                />
                            </FormField>
                        </>
                    )}
                </SpaceBetween>
            </SpaceBetween>
            {props.configuration && ingestionStatus === IngestionJobStatus.InProgress && (
                <Alert statusIconAriaLabel="Info" header="Knowledge Base Update in Progress">
                    The chatbot will be available once the knowledge base finishes updating. This
                    process may take a few minutes depending on the size of your content.
                </Alert>
            )}
        </SpaceBetween>
    );
}
