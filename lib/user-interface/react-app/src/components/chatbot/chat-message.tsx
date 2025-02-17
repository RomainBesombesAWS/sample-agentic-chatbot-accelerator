/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { useState } from "react";
import {
    ChatBotHistoryItem,
    ChatBotMessageType,
    ChatBotConfiguration,
    Reference,
} from "./types";

import ChatBubble from "@cloudscape-design/chat-components/chat-bubble";
import Avatar from "@cloudscape-design/chat-components/avatar";
import { StorageHelper } from "../../common/helpers/storage-helper";
import {
    ExpandableSection,
    Button,
    Modal,
} from "@cloudscape-design/components";

export interface ChatMessageProps {
    message: ChatBotHistoryItem;
    configuration?: ChatBotConfiguration;
}

export default function ChatMessage(props: ChatMessageProps) {
    let content = "";
    const [selectedContent, setSelectedContent] = useState<{
        visible: boolean;
        content: string;
        title: string;
    }>({
        visible: false,
        content: "",
        title: "",
    });

    if (props.message.content && props.message.content.length > 0) {
        content = props.message.content;
        console.log("References:");
        console.log(props.message.references);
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

    const renderContent = (content: string) => {
        // Split content by new lines
        return content.split('\n').map((line, index) => {
          // Replace <sup> tags with actual React elements
          const parts = line.split(/(<sup>.*?<\/sup>)/g);

          return (
            <p key={index}>
              {parts.map((part: string, partIndex: number) => {
                if (part.startsWith('<sup>')) {
                  // Extract the content between <sup> tags
                  const supContent = part.replace(/<\/?sup>/g, '');
                  return <sup key={partIndex}>{supContent}</sup>;
                }
                return part;
              })}
            </p>
          );
        });
      };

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
                    {content.length > 0 ? renderContent(content) : "Generating an answer..."}{" "}
                    {props.message.references && (
                        <ExpandableSection header="Sources">
                            <ul>
                                {JSON.parse(props.message.references).map(
                                    (reference: Reference) => (
                                        <li key={reference.referenceId}>
                                            [{reference.referenceId}]{" "}
                                            {reference.documentTitle} - page{" "}
                                            {reference.pageNumber}{" "}
                                            <Button
                                                variant="link"
                                                onClick={() =>
                                                    setSelectedContent({
                                                        visible: true,
                                                        content:
                                                            reference.content,
                                                        title: reference.documentTitle,
                                                    })
                                                }
                                            >
                                                View chunk
                                            </Button>
                                        </li>
                                    )
                                )}
                            </ul>
                        </ExpandableSection>
                    )}
                    <Modal
                        visible={selectedContent.visible}
                        onDismiss={() =>
                            setSelectedContent({
                                visible: false,
                                content: "",
                                title: "",
                            })
                        }
                        header={selectedContent.title}
                    >
                        {selectedContent.content}
                    </Modal>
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
