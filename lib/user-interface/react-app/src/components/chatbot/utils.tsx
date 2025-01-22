import {
    ChatBotAction,
    ChatBotHistoryItem,
    ChatBotMessageResponse,
    ChatBotMessageType,
} from "./types";

export function updateMessageHistoryRef(
    sessionId: string,
    messageHistory: ChatBotHistoryItem[],
    response: ChatBotMessageResponse
) {
    // TODO review this function
    if (response.data.sessionId !== sessionId) return;

    if (
        response.action === ChatBotAction.FinalResponse ||
        response.action === ChatBotAction.Error
    ) {
        const content = response.data?.content;
        const rationales = response.data?.rationales;
        const references = response.data?.references;
        const hasContent = typeof content !== "undefined";

        if (
            messageHistory.length > 0 &&
            messageHistory.at(-1)?.type !== ChatBotMessageType.Human
        ) {
            const lastMessage = messageHistory[messageHistory.length - 1];

            if (hasContent || lastMessage.content.length > 0) {
                messageHistory[messageHistory.length - 1] = {
                    ...lastMessage,
                    type: ChatBotMessageType.AI,
                    content: content ?? lastMessage.content,
                    rationales: rationales ?? lastMessage.rationales,
                    references: references ?? lastMessage.references,
                };
            }
        } else {
            if (hasContent) {
                messageHistory.push({
                    type: ChatBotMessageType.AI,
                    content: content,
                    rationales: rationales,
                    references: references,
                });
            }
        }
    } else {
        console.error(`Unrecognized type ${response.action}`);
    }
}
