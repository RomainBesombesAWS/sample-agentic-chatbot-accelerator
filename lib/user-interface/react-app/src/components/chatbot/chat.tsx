/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { Alert, SpaceBetween, StatusIndicator } from "@cloudscape-design/components";
import { generateClient } from "aws-amplify/api";
import { useContext, useEffect, useState } from "react";
import { v4 as uuidv4 } from "uuid";

import { useTranslation } from "react-i18next";
import { AppContext } from "../../common/app-context";
import { CHATBOT_NAME } from "../../common/constants";
import { getSession } from "../../graphql/queries";
import styles from "../../styles/chat.module.scss";
import { ExecutionMode } from "../admin/configure/types";
import ChatInputPanel, { ChatScrollState } from "./chat-input-panel";
import ChatMessage from "./chat-message";
import {
    ChatBotHistoryItem,
    ChatBotMessageType,
    ChatbotMode,
    Feedback,
    InferenceConfiguration,
} from "./types";

/**
 * Chat Component
 *
 * This component renders a chat interface with message history and input panel.
 * It manages the chat session, message history, and configuration.
 *
 * @param {Object} props - Component props
 * @param {string} [props.sessionId] - Optional session ID for loading an existing chat session
 */
export default function Chat(props: { sessionId?: string }) {
    const appContext = useContext(AppContext);
    const [running, setRunning] = useState<boolean>(false);
    const [session, setSession] = useState<{ id: string; loading: boolean }>({
        id: props.sessionId ?? uuidv4(),
        loading: typeof props.sessionId !== "undefined",
    });
    const [initError, setInitError] = useState<string | undefined>(undefined);
    const [configuration, setConfiguration] = useState<InferenceConfiguration | null>(null);
    const [messageHistory, setMessageHistory] = useState<ChatBotHistoryItem[]>([]);
    const { t } = useTranslation("LOGOS");

    const [annex, setAnnex] = useState<React.ReactElement | null>(null);

    useEffect(() => {
        if (!appContext) return;

        setMessageHistory([]);

        (async () => {
            if (!props.sessionId) {
                setSession({ id: uuidv4(), loading: false });
                return;
            }

            setSession({ id: props.sessionId, loading: true });
            const apiClient = generateClient();

            try {
                const result = await apiClient.graphql({
                    query: getSession,
                    variables: { id: props.sessionId },
                });
                if (result.data?.getSession?.history) {
                    // load history
                    console.log(result.data.getSession);
                    ChatScrollState.skipNextHistoryUpdate = true;
                    ChatScrollState.skipNextScrollEvent = true;
                    console.log("History", result.data.getSession.history);
                    setMessageHistory(
                        result
                            .data!.getSession!.history.filter((x) => x !== null)
                            .map((x) => ({
                                type: x!.type as ChatBotMessageType,
                                content: x!.content,
                                references: x!.references ? x!.references : undefined,
                                messageId: x.messageId,
                                feedback: x!.feedback
                                    ? (JSON.parse(x!.feedback) as Feedback)
                                    : undefined,
                                complete: true,
                            })),
                    );
                    console.log("Configuration", result.data.getSession.configuration);

                    setConfiguration({
                        label: result.data.getSession.configuration
                            ? result.data.getSession.configuration.id
                            : "",
                        value: result.data.getSession.configuration
                            ? result.data.getSession.configuration.value
                            : "",
                        mode: result.data.getSession.configuration?.executionMode
                            ? result.data.getSession.configuration.executionMode ===
                              ExecutionMode.BEDROCK_AGENT
                                ? ChatbotMode.BedrockAgent
                                : result.data.getSession.configuration.executionMode ===
                                    ExecutionMode.STRANDS_AGENT
                                  ? ChatbotMode.StrandsAgent
                                  : ChatbotMode.KnowledgeBase
                            : ChatbotMode.KnowledgeBase,
                    });
                    window.scrollTo({
                        top: 0,
                        behavior: "instant",
                    });
                }
            } catch (error) {
                console.log(error);
            }

            setSession({ id: props.sessionId, loading: false });
            setRunning(false);
        })();
    }, [appContext, props.sessionId]); // will activate only if app context or sessionId change

    const handleNewChat = () => {
        // Generate a new UUID for the session
        const newSessionId = uuidv4();
        // Reset the message history
        setMessageHistory([]);
        // Update the session state
        setSession({ id: newSessionId, loading: false });
        // Reset any errors
        setInitError(undefined);

        setConfiguration(null);
    };

    return (
        <div
            style={{
                display: "grid",
                gridTemplateColumns: annex ? "1fr 2fr" : "1fr",
                width: "100%",
                height: "100%", // Adjust as needed
            }}
        >
            <div className={styles.chat_meta_container}>
                <div className={styles.chat_container}>
                    {initError && (
                        <Alert
                            statusIconAriaLabel="Error"
                            type="error"
                            header="Unable to initialize the chatbot"
                        >
                            {initError}
                        </Alert>
                    )}
                    <SpaceBetween direction="vertical" size="m">
                        {messageHistory.map((message, idx) => (
                            <ChatMessage
                                key={idx}
                                message={message}
                                sessionId={session.id}
                                setAnnex={setAnnex}
                            />
                        ))}
                    </SpaceBetween>
                    <div className={styles.welcome_text}>
                        {messageHistory.length == 0 && !session?.loading && (
                            <center>{CHATBOT_NAME}</center>
                        )}
                        {session?.loading && (
                            <StatusIndicator type="loading">
                                {t("CHATBOT.PLAYGROUND.LOADING_MSG")}
                            </StatusIndicator>
                        )}
                    </div>

                    <div className={styles.input_container}>
                        <ChatInputPanel
                            session={session}
                            running={running}
                            setRunning={setRunning}
                            messageHistory={messageHistory}
                            setMessageHistory={(history) => setMessageHistory(history)}
                            setInitErrorMessage={(error) => setInitError(error)}
                            configuration={configuration}
                            setConfiguration={setConfiguration}
                            handleNewChat={handleNewChat}
                        />
                    </div>
                </div>
            </div>
            {annex}{" "}
        </div>
    );
}
