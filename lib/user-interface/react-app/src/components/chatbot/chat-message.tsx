/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { useState } from "react";
import {
    ChatBotHistoryItem,
    ChatBotMessageType,
    ChatBotConfiguration,
} from "./types";
import {
    Box,
    Container,
    Spinner,
    ExpandableSection,
    Popover,
    StatusIndicator,
    Button,
    TextContent,
    SpaceBetween,
} from "@cloudscape-design/components";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "../../styles/chat.module.scss";
import { JsonView, darkStyles } from "react-json-view-lite";

export interface ChatMessageProps {
    message: ChatBotHistoryItem;
    configuration?: ChatBotConfiguration;
}

export default function ChatMessage(props: ChatMessageProps) {
    const [loading] = useState<boolean>(false);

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
                <Container
                    data-locator="chatbot-ai-container"
                    footer={
                        (props.message.rationales ||
                            props.message.references) && (
                            <SpaceBetween direction="horizontal" size="m">
                                {props.message.rationales && (
                                    <ExpandableSection
                                        variant="footer"
                                        headerText="Logica"
                                    >
                                        <JsonView
                                            data={JSON.parse(
                                                props.message.rationales
                                            )}
                                            style={{
                                                ...darkStyles,
                                                stringValue: "jsonStrings",
                                                numberValue: "jsonNumbers",
                                                booleanValue: "jsonBool",
                                                nullValue: "jsonNull",
                                                container: "jsonContainer",
                                            }}
                                            shouldExpandNode={(level) =>
                                                level < 2
                                            }
                                        ></JsonView>
                                    </ExpandableSection>
                                )}
                                {props.message.references && (
                                    <ExpandableSection
                                        variant="footer"
                                        headerText="Risorse Digitali"
                                    >
                                        <JsonView
                                            shouldExpandNode={(level) =>
                                                level < 2
                                            }
                                            data={JSON.parse(
                                                props.message.references
                                            )}
                                            style={{
                                                ...darkStyles,
                                                stringValue: "jsonStrings",
                                                numberValue: "jsonNumbers",
                                                booleanValue: "jsonBool",
                                                nullValue: "jsonNull",
                                                container: "jsonContainer",
                                            }}
                                        ></JsonView>
                                    </ExpandableSection>
                                )}
                            </SpaceBetween>
                        )
                    }
                >
                    {content?.length === 0 ? (
                        <Box>
                            <Spinner />
                        </Box>
                    ) : null}
                    {props.message.content.length > 0 ? (
                        <div className={styles.btn_chatbot_message_copy}>
                            <Popover
                                data-locator="copy-clipboard"
                                size="medium"
                                position="top"
                                triggerType="custom"
                                dismissButton={false}
                                content={
                                    <StatusIndicator type="success">
                                        Copied to clipboard
                                    </StatusIndicator>
                                }
                            >
                                <Button
                                    variant="inline-icon"
                                    iconName="copy"
                                    onClick={() => {
                                        navigator.clipboard.writeText(
                                            props.message.content
                                        );
                                    }}
                                />
                            </Popover>
                        </div>
                    ) : null}
                    <ReactMarkdown
                        children={content}
                        remarkPlugins={[remarkGfm]}
                        components={{
                            pre(props) {
                                const { children, ...rest } = props;
                                return (
                                    <pre
                                        {...rest}
                                        className={styles.codeMarkdown}
                                    >
                                        {children}
                                    </pre>
                                );
                            },
                            table(props) {
                                const { children, ...rest } = props;
                                return (
                                    <table
                                        {...rest}
                                        className={styles.markdownTable}
                                    >
                                        {children}
                                    </table>
                                );
                            },
                            th(props) {
                                const { children, ...rest } = props;
                                return (
                                    <th
                                        {...rest}
                                        className={styles.markdownTableCell}
                                    >
                                        {children}
                                    </th>
                                );
                            },
                            td(props) {
                                const { children, ...rest } = props;
                                return (
                                    <td
                                        {...rest}
                                        className={styles.markdownTableCell}
                                    >
                                        {children}
                                    </td>
                                );
                            },
                        }}
                    />
                </Container>
            )}
            {loading && (
                <Box float="left">
                    <Spinner />
                </Box>
            )}
            {props.message?.type === ChatBotMessageType.Human && (
                <TextContent>
                    <strong>{props.message.content}</strong>
                </TextContent>
            )}
        </div>
    );
}
