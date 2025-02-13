/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { generateClient } from 'aws-amplify/api';
import {
    Button,
    Container,
    SpaceBetween,
    Spinner,
    // StatusIndicator,
} from "@cloudscape-design/components";
import {
    Dispatch,
    SetStateAction,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from "react";
import { ReadyState } from "react-use-websocket";
import TextareaAutosize from "react-textarea-autosize";

import { Utils } from "../../common/utils";
import { receiveMessages } from "../../graphql/subscriptions";
import { sendQuery } from "../../graphql/mutations";
import styles from "../../styles/chat.module.scss";

import ConfigDialog from "./config-dialog";
import {
    ChatBotAction,
    ChatBotConfiguration,
    ChatBotHeartbeatRequest,
    ChatBotHistoryItem,
    ChatBotMessageResponse,
    ChatBotMessageType,
    ChatBotRunRequest,
    ChatInputState,
    LLMToken,
} from "./types";
import { updateMessageHistoryRef } from "./utils";

export interface ChatInputPanelProps {
    /**
     * Indicates whether the chat is currently processing a request.
     * @type {boolean}
     */
    running: boolean;

    /**
     * Function to update the running state.
     * @type {Dispatch<SetStateAction<boolean>>}
     */
    setRunning: Dispatch<SetStateAction<boolean>>;

    /**
     * Object containing session information.
     * @property {string} id - Unique identifier for the current session.
     * @property {boolean} loading - Indicates if the session is in a loading state.
     */
    session: { id: string; loading: boolean };

    /**
     * Array of chat history items, representing the conversation.
     * @type {ChatBotHistoryItem[]}
     */
    messageHistory: ChatBotHistoryItem[];

    /**
     * Function to update the message history.
     * @param {ChatBotHistoryItem[]} history - The new message history array.
     */
    setMessageHistory: (history: ChatBotHistoryItem[]) => void;

    /**
     * Configuration object for the chatbot.
     * @type {ChatBotConfiguration}
     */
    configuration: ChatBotConfiguration;

    /**
     * Function to update the chatbot configuration.
     * @type {Dispatch<SetStateAction<ChatBotConfiguration>>}
     */
    setConfiguration: Dispatch<SetStateAction<ChatBotConfiguration>>;

    /**
     * Optional function to set an error message during initialization.
     * @param {string} [error] - The error message to set.
     */
    setInitErrorMessage?: (error?: string) => void;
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
    const [state, setState] = useState<ChatInputState>({
        value: "",
    });
    const [configDialogVisible, setConfigDialogVisible] = useState(false);
    const [readyState, setReadyState] = useState<ReadyState>(
        ReadyState.UNINSTANTIATED
    );
    const messageHistoryRef = useRef<ChatBotHistoryItem[]>([]);

    const client = generateClient();

    useEffect(() => {
        messageHistoryRef.current = props.messageHistory;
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

            const sub = await client.graphql(
                {
                    query: receiveMessages,
                    variables: {
                        sessionId: props.session.id,
                    },
                    authMode: "userPool",
                }
            ).subscribe({
                next: (message) => {
                    const data = message.data!.receiveMessages?.data;
                    if (data !== undefined && data !== null) {
                        const response: ChatBotMessageResponse =
                            JSON.parse(data);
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

            const request: ChatBotHeartbeatRequest = {
                action: ChatBotAction.Heartbeat,
                data: {
                    sessionId: props.session.id,
                },
            };
            const result = client.graphql({
                query: sendQuery,
                variables: {
                    data: JSON.stringify(request),
                },
            });
            Promise.all([result])
                .then((x) => console.log("Query successful", x))
                .catch((err) => {
                    console.log(Utils.getErrorMessage(err));
                });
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

    /* handles window scroll events */
    useEffect(() => {
        const onWindowScroll = () => {
            if (ChatScrollState.skipNextScrollEvent) {
                ChatScrollState.skipNextScrollEvent = false;
                return;
            }

            const isScrollToTheEnd =
                Math.abs(
                    window.innerHeight +
                        window.scrollY -
                        document.documentElement.scrollHeight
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

    /* manages scrolling behavior in a chat interface */
    useLayoutEffect(() => {
        if (ChatScrollState.skipNextHistoryUpdate) {
            ChatScrollState.skipNextHistoryUpdate = false;
            return;
        }

        if (
            !ChatScrollState.userHasScrolled &&
            props.messageHistory.length > 0
        ) {
            ChatScrollState.skipNextScrollEvent = true;
            window.scrollTo({
                top: document.documentElement.scrollHeight + 1000,
                behavior: "instant",
            });
        }
    }, [props.messageHistory]);

    /* Responsible for sending a message in the chat application */
    const handleSendMessage = async (): Promise<void> => {
        if (props.running) return;
        if (readyState !== ReadyState.OPEN) return;
        ChatScrollState.userHasScrolled = false;
        const value = state.value.trim();

        const request: ChatBotRunRequest = {
            action: ChatBotAction.Run,
            data: {
                text: value,
                sessionId: props.session.id,
                inferenceConfig: {
                    modelId: props.configuration.modelId,
                    maxTokens: props.configuration.maxTokens,
                    temperature: props.configuration.temperature,
                },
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
                content: value,
            },
            {
                type: ChatBotMessageType.AI,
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
            messageHistoryRef.current[
                messageHistoryRef.current.length - 1
            ].content =
                "**Error**, Unable to process the request: " +
                Utils.getErrorMessage(err);
            props.setMessageHistory(messageHistoryRef.current);
        }
    };

    // const connectionStatus = {
    //     [ReadyState.CONNECTING]: "Connecting",
    //     [ReadyState.OPEN]: "Open",
    //     [ReadyState.CLOSING]: "Closing",
    //     [ReadyState.CLOSED]: "Closed",
    //     [ReadyState.UNINSTANTIATED]: "Uninstantiated",
    // }[readyState];

    return (
        <SpaceBetween direction="vertical" size="l">
            <Container>
                <div className={styles.input_textarea_container}>
                    <TextareaAutosize
                        data-locator="prompt-input"
                        className={styles.input_textarea}
                        maxRows={6}
                        minRows={1}
                        spellCheck={true}
                        autoFocus
                        onChange={(e) => {
                            setState((state) => ({
                                ...state,
                                value: e.target.value,
                            }));
                        }}
                        onKeyDown={(e) => {
                            if (e.key == "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                handleSendMessage();
                            }
                        }}
                        value={state.value}
                        placeholder={"Write a message..."}
                    />
                    <div style={{ marginLeft: "80%" }}>
                        <Button
                            fullWidth={true}
                            data-locator="submit-prompt"
                            disabled={
                                readyState !== ReadyState.OPEN ||
                                props.running ||
                                state.value.trim().length === 0 ||
                                props.session.loading
                            }
                            onClick={handleSendMessage}
                            iconAlign="right"
                            iconName={
                                !props.running
                                    ? "angle-right-double"
                                    : undefined
                            }
                            variant="primary"
                        >
                            {props.running ? (
                                <>
                                    Loading&nbsp;&nbsp;
                                    <Spinner />
                                </>
                            ) : (
                                "Send"
                            )}
                        </Button>
                    </div>
                </div>
            </Container>
            {/* <div className={styles.input_controls}> */}
            <SpaceBetween direction="vertical" size="s" alignItems="end">
                {/* <StatusIndicator
                    type={
                        readyState === ReadyState.OPEN
                        ? "success"
                        : readyState === ReadyState.CONNECTING ||
                        readyState === ReadyState.UNINSTANTIATED
                        ? "in-progress"
                        : "error"
                        }
                        >
                        {readyState === ReadyState.OPEN
                        ? "Connesso"
                        : connectionStatus}
                        </StatusIndicator> */}
                    <ConfigDialog
                        sessionId={props.session.id}
                        visible={configDialogVisible}
                        setVisible={setConfigDialogVisible}
                        configuration={props.configuration}
                        setConfiguration={props.setConfiguration}
                    />
                    <Button
                        iconName="settings"
                        variant="icon"
                        onClick={() => setConfigDialogVisible(true)}
                    />
            </SpaceBetween>
        </SpaceBetween>
    );
}
