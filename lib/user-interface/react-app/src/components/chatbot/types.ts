/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
// ---------------------------- Enums --------------------------------
export enum ChatBotMessageType {
    AI = "assistant",
    Human = "user",
}

export enum ChatBotAction {
    Heartbeat = "heartbeat",
    Run = "run",
    FinalResponse = "final_response",
    Error = "error",
    LLMNewToken = "on_new_llm_token",
    ThinkingProcessToken = "on_thinking_token",
}

export enum ChatbotMode {
    KnowledgeBase = "knowledgebase",
    StrandsAgent = "strandsAgent",
}

export enum IngestionJobStatus {
    Checking = "checking",
    InProgress = "in_progress",
    Ready = "ready",
    Broken = "broken",
}

export enum Framework {
    BEDROCK_MANAGED = "BEDROCK_MANAGED", // unused - legacy code
    STRANDS = "STRANDS", // unused - legacy code
    AGENT_CORE = "AGENT_CORE",
}

// -------------------------- Interfaces -----------------------------
export interface InferenceConfiguration {
    label: string;
    value: string;
    mode: ChatbotMode;
}

export interface GroupedInferenceConfiguration {
    label: string;
    options: InferenceConfiguration[];
}

export interface LLMToken {
    sequenceNumber: number;
    runId?: string;
    value: string;
}

export interface Feedback {
    sentiment: string;
    notes: string;
    // harmful?: boolean;
    // incomplete?: boolean;
    // inaccurate?: boolean;
    // other?: boolean;
}

export interface ChatBotHistoryItem {
    type: ChatBotMessageType;
    content: string;
    tokens?: LLMToken[];
    references?: string;
    feedback?: Feedback;
    messageId: string;
    complete?: boolean;
}

export interface Reference {
    referenceId: number;
    uri: string;
    pageNumber?: number;
    content: string;
    documentTitle: string;
}

export interface ChatInputState {
    value: string;
}

export interface ChatBotMessageResponse {
    action: ChatBotAction;
    data: {
        sessionId: string;
        content?: string;
        token?: LLMToken;
        references?: string;
        messageId: string;
    };
}

export interface ChatBotHeartbeatRequest {
    action: ChatBotAction.Heartbeat;
    framework: Framework;
    data: {
        sessionId: string;
    };
}

export interface ChatBotRunRequest {
    action: ChatBotAction.Run;
    framework: Framework;
    data: {
        sessionId: string;
        messageId: string;
        text: string;
        inferenceConfig?: string;
        inferenceConfigName?: string;
        mode?: ChatbotMode;
        agentRuntimeId?: string;
        qualifier?: string;
    };
}
