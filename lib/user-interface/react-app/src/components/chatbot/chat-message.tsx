/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { generateClient } from "aws-amplify/api";

import { useState } from "react";
import { ChatBotHistoryItem, ChatBotMessageType, Reference } from "./types";

import ChatBubble from "@cloudscape-design/chat-components/chat-bubble";
import Avatar from "@cloudscape-design/chat-components/avatar";
import { StorageHelper } from "../../common/helpers/storage-helper";
import {
    Button,
    ExpandableSection,
    Modal,
    SpaceBetween,
} from "@cloudscape-design/components";
import { getPresignedUrl as getPresignedUrlQuery } from "../../graphql/queries";
import { useTranslation } from 'react-i18next';
import MessageFeedback from "./feedback";

export interface ChatMessageProps {
    message: ChatBotHistoryItem;
    sessionId: string;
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
    const { t } = useTranslation("LOGOS");
    const client = generateClient();

    if (props.message.content && props.message.content.length > 0) {
        content = props.message.content;
        // console.log("References:");
        // console.log(props.message.references);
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
        return content.split("\n").map((line, index) => {
            // Replace <sup> tags with actual React elements
            const parts = line.split(/(<sup>.*?<\/sup>)/g);

            return (
                <p key={index}>
                    {parts.map((part: string, partIndex: number) => {
                        if (part.startsWith("<sup>")) {
                            // Extract the content between <sup> tags
                            const supContent = part.replace(/<\/?sup>/g, "");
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
                    {content.length > 0
                        ? renderContent(content)
                        : "Generating an answer..."}{" "}

                    {props.message.complete &&
                        <MessageFeedback message={props.message} sessionId={props.sessionId} />}

                    {props.message.references &&
                        JSON.parse(props.message.references).length > 0 && (
                            <ExpandableSection headerText="Sources">
                                <ul>
                                    {JSON.parse(props.message.references).map(
                                        (reference: Reference) => (
                                            <li key={reference.referenceId}>
                                                <SpaceBetween
                                                    direction="horizontal"
                                                    size="xs"
                                                >
                                                    {reference.uri?.startsWith(
                                                        "s3://"
                                                    ) ? (
                                                        <Button
                                                            variant="link"
                                                            loading={false}
                                                            iconAlign="left"
                                                            onClick={async (
                                                                event
                                                            ) => {
                                                                event.preventDefault();
                                                                try {
                                                                    if (
                                                                        reference.pageNumber &&
                                                                        isNaN(
                                                                            Number(
                                                                                reference.pageNumber
                                                                            )
                                                                        )
                                                                    ) {
                                                                        reference.pageNumber =
                                                                            undefined;
                                                                    }
                                                                    const response =
                                                                        await client.graphql(
                                                                            {
                                                                                query: getPresignedUrlQuery,
                                                                                variables:
                                                                                {
                                                                                    s3Uri: reference.uri,
                                                                                    pageNumber:
                                                                                        reference.pageNumber,
                                                                                },
                                                                            }
                                                                        );
                                                                    window.open(
                                                                        response
                                                                            .data
                                                                            .getPresignedUrl!,
                                                                        "_blank"
                                                                    );
                                                                } catch (error) {
                                                                    console.error(
                                                                        "Error generating presigned URL:",
                                                                        error
                                                                    );
                                                                }
                                                            }}
                                                        >
                                                            [
                                                            {
                                                                reference.referenceId
                                                            }
                                                            ]{" "}
                                                            {
                                                                reference.documentTitle
                                                            }
                                                            {reference.pageNumber && ((reference.pageNumber as unknown) as string) !== "None" &&
                                                                ` - page ${reference.pageNumber}`}{" "}
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            href={reference.uri}
                                                            external
                                                            iconAlign="left"
                                                            variant="link"
                                                        >
                                                            [{reference.referenceId}]{" "}
                                                            {reference.documentTitle}
                                                        </Button>
                                                    )}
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
                                                        {t("CHATBOT.PLAYGROUND.VIEW_CHUNK_MSG")}
                                                    </Button>
                                                </SpaceBetween>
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
