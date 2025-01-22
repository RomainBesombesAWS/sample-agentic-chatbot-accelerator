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
}

// -------------------------- Interfaces -----------------------------
export interface ChatBotConfiguration {
    maxTokens: number;
    temperature: number;
    modelId: string;
}

export interface ChatBotHistoryItem {
    type: ChatBotMessageType;
    content: string;
    rationales?: string;
    references?: string;
}

export interface ChatInputState {
    value: string;
}

export interface ChatBotMessageResponse {
    action: ChatBotAction;
    data: {
        sessionId: string;
        content?: string;
        rationales?: string;
        references?: string;
    };
}

export interface ChatBotHeartbeatRequest {
    action: ChatBotAction.Heartbeat;
    data: {
        sessionId: string;
    };
}

export interface ChatBotRunRequest {
    action: ChatBotAction.Run;
    data: {
        sessionId: string;
        text: string;
        inferenceConfig?: Record<string, string | boolean | number>;
    };
}
