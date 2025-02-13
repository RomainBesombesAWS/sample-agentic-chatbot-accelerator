/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import {
    ChatBotHistoryItem,
    ChatBotMessageType,
    ChatBotConfiguration,
} from "./types";

import ChatBubble from "@cloudscape-design/chat-components/chat-bubble";
import Avatar from "@cloudscape-design/chat-components/avatar";
import { StorageHelper } from "../../common/helpers/storage-helper";

export interface ChatMessageProps {
    message: ChatBotHistoryItem;
    configuration?: ChatBotConfiguration;
}

export default function ChatMessage(props: ChatMessageProps) {
    let content = "";
    console.log("Rationales");
    console.log(props.message.rationales);

    if (props.message.content && props.message.content.length > 0) {
        content = props.message.content;
        // TODO insert the references here
    } else if (props.message.tokens && props.message.tokens.length > 0) {
        let currentSequence: number | undefined = undefined;
        for (const token of props.message.tokens) {
            if (
                currentSequence === undefined ||
                currentSequence + 1 == token.sequenceNumber
            ) {
                currentSequence = token.sequenceNumber;
                content += token.value;
            }
        }
    }

    return (
        <div>
            {props.message?.type === ChatBotMessageType.AI && (
                <ChatBubble
                    ariaLabel="Avatar of generative AI assistant"
                    type="incoming"
                    avatar={
                        <Avatar
                            ariaLabel="Avatar of generative AI assistant"
                            color="gen-ai"
                            iconName="gen-ai"
                            loading={content?.length === 0}
                        />
                    }
                >
                    {content.length > 0 ? content : "Generating an answer..."}{" "}
                </ChatBubble>
            )}

            {props.message?.type === ChatBotMessageType.Human && (
                <ChatBubble
                    ariaLabel="User"
                    type="outgoing"
                    avatar={
                        <Avatar
                            ariaLabel={StorageHelper.getUserName()}
                            tooltipText={StorageHelper.getUserName()}
                            initials={StorageHelper.getUserInitials()}
                        />
                    }
                >
                    {props.message.content}
                </ChatBubble>
            )}
        </div>
    );
}
