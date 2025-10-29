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
) {
    if (response.data.sessionId !== sessionId) return;

    // console.log(response.data);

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

        if (
            messageHistory.length > 0 &&
            messageHistory[messageHistory.length - 1]?.type !== ChatBotMessageType.Human
        ) {
            const lastMessageId = messageHistory.length - 1;
            const lastMessage = messageHistory[lastMessageId];
            lastMessage.complete =
                lastMessage.complete || response.action === ChatBotAction.FinalResponse;

            if (messageTokens[lastMessageId] === undefined) {
                messageTokens[lastMessageId] = [];
            }
            lastMessage.tokens = messageTokens[lastMessageId];
            if (hasToken) {
                lastMessage.tokens.push(token);
            }

            lastMessage.tokens.sort((a, b) => a.sequenceNumber - b.sequenceNumber);
            if (lastMessage.tokens.length > 0) {
                const lastRunId = lastMessage.tokens[lastMessage.tokens.length - 1].runId;
                if (lastRunId) {
                    lastMessage.tokens = lastMessage.tokens.filter(
                        (lambda) => lambda.runId === lastRunId,
                    );
                }
            }

            if (hasContent || lastMessage.content.length > 0) {
                messageHistory[messageHistory.length - 1] = {
                    ...lastMessage,
                    type: ChatBotMessageType.AI,
                    content: content ?? lastMessage.content,
                    references: references ?? lastMessage.references,
                    tokens: lastMessage.tokens,
                };
            } else {
                messageHistory[messageHistory.length - 1] = {
                    ...lastMessage,
                    type: ChatBotMessageType.AI,
                    content: "",
                    tokens: lastMessage.tokens,
                };
            }
        } else {
            if (hasContent) {
                const tokens = hasToken ? [token] : [];
                messageHistory.push({
                    type: ChatBotMessageType.AI,
                    messageId: response.data.messageId,
                    content: content,
                    references: references,
                    tokens: tokens,
                    complete: response.action === ChatBotAction.FinalResponse,
                });
            } else if (typeof token !== "undefined") {
                messageHistory.push({
                    type: ChatBotMessageType.AI,
                    messageId: response.data.messageId,
                    content: token.value,
                    references: references,
                    tokens: [token],
                    complete: response.action === ChatBotAction.FinalResponse,
                });
            }
        }
    } else {
        console.error(`Unrecognized type ${response.action}`);
    }
}
