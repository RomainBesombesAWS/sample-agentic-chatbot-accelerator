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
    messageTokens: { [key: string]: LLMToken[] }
) {
    if (response.data.sessionId !== sessionId) return;

    console.log(response.data);

    if (
        response.action === ChatBotAction.FinalResponse ||
        response.action === ChatBotAction.LLMNewToken ||
        response.action === ChatBotAction.Error
    ) {
        const content = response.data?.content;
        const token = response.data?.token;
        const rationales = response.data?.rationales;
        const references = response.data?.references;
        const hasContent = typeof content !== "undefined";
        const hasToken = typeof token !== "undefined";

        if (
            messageHistory.length > 0 &&
            messageHistory.at(-1)?.type !== ChatBotMessageType.Human
        ) {
            const lastMessageId = messageHistory.length - 1;
            const lastMessage = messageHistory[lastMessageId];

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
                    lastMessage.tokens = lastMessage.tokens.filter( (lambda) => lambda.runId === lastRunId);
                }
            }

            if (hasContent || lastMessage.content.length > 0) {
                messageHistory[messageHistory.length - 1] = {
                    ...lastMessage,
                    type: ChatBotMessageType.AI,
                    content: content ?? lastMessage.content,
                    rationales: rationales ?? lastMessage.rationales,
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
                    content: content,
                    rationales: rationales,
                    references: references,
                    tokens: tokens,
                });
            } else if (typeof token !== "undefined"){
                messageHistory.push({
                    type: ChatBotMessageType.AI,
                    content: token.value,
                    rationales: rationales,
                    references: references,
                    tokens: [token],
                  });
            }
        }
    } else {
        console.error(`Unrecognized type ${response.action}`);
    }
}
