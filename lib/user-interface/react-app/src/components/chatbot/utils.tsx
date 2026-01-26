import {
    ChatBotAction,
    ChatBotHistoryItem,
    ChatBotMessageResponse,
    ChatBotMessageType,
    LLMToken,
} from "./types";

export function updateMessageHistoryRef(
    sessionId: string,
    messageHistory: ChatBotHistoryItem[],
    response: ChatBotMessageResponse,
    messageTokens: { [key: string]: LLMToken[] },
    // thinkingTokens: { [key: string]: LLMToken[] }, // Add this parameter - TEMPORARILY DISABLED
) {
    if (response.data.sessionId !== sessionId) return;

    if (
        response.action === ChatBotAction.FinalResponse ||
        response.action === ChatBotAction.LLMNewToken ||
        response.action === ChatBotAction.ThinkingProcessToken ||
        response.action === ChatBotAction.Error
    ) {
        const content = response.data?.content;
        const token = response.data?.token;
        const references = response.data?.references;
        const hasContent = typeof content !== "undefined";
        const hasToken = typeof token !== "undefined";
        // const isThinkingToken = response.action === ChatBotAction.ThinkingProcessToken; // TEMPORARILY DISABLED

        if (
            messageHistory.length > 0 &&
            messageHistory[messageHistory.length - 1]?.type !== ChatBotMessageType.Human
        ) {
            const lastMessageId = messageHistory.length - 1;
            const lastMessage = messageHistory[lastMessageId];
            lastMessage.complete =
                lastMessage.complete || response.action === ChatBotAction.FinalResponse;

            // Initialize token arrays
            if (messageTokens[lastMessageId] === undefined) {
                messageTokens[lastMessageId] = [];
            }
            // if (thinkingTokens[lastMessageId] === undefined) { // TEMPORARILY DISABLED
            //     thinkingTokens[lastMessageId] = [];
            // }

            // Add token to appropriate array
            if (hasToken) {
                // if (isThinkingToken) { // TEMPORARILY DISABLED
                //     thinkingTokens[lastMessageId].push(token);
                // } else {
                messageTokens[lastMessageId].push(token);
                // }
            }

            // Sort and filter tokens
            lastMessage.tokens = messageTokens[lastMessageId].sort(
                (a, b) => a.sequenceNumber - b.sequenceNumber,
            );
            // lastMessage.thinkingTokens = thinkingTokens[lastMessageId].sort( // TEMPORARILY DISABLED
            //     (a, b) => a.sequenceNumber - b.sequenceNumber,
            // );

            // Filter by latest runId
            if (lastMessage.tokens.length > 0) {
                const lastRunId = lastMessage.tokens[lastMessage.tokens.length - 1].runId;
                if (lastRunId) {
                    lastMessage.tokens = lastMessage.tokens.filter((t) => t.runId === lastRunId);
                }
            }
            // if (lastMessage.thinkingTokens.length > 0) { // TEMPORARILY DISABLED
            //     const lastRunId =
            //         lastMessage.thinkingTokens[lastMessage.thinkingTokens.length - 1].runId;
            //     if (lastRunId) {
            //         lastMessage.thinkingTokens = lastMessage.thinkingTokens.filter(
            //             (t) => t.runId === lastRunId,
            //         );
            //     }
            // }

            messageHistory[messageHistory.length - 1] = {
                ...lastMessage,
                type: ChatBotMessageType.AI,
                content: hasContent ? content : lastMessage.content,
                references: references ?? lastMessage.references,
                tokens: lastMessage.tokens,
                // thinkingTokens: lastMessage.thinkingTokens, // TEMPORARILY DISABLED
            };
        }
    }
}
