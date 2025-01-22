/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    ...
*/
import { Header, HelpPanel } from "@cloudscape-design/components";
import BaseAppLayout from "../../components/base-app-layout";
import { useParams } from "react-router-dom";
import Chat from "../../components/chatbot/chat";
export default function Playground() {
    const { sessionId } = useParams();

    return (
        <BaseAppLayout
            info={
                <HelpPanel header={<Header variant="h3">User's Guide</Header>}>
                    <p>
                        Provide to Bedrock a topic and the age of your kid to come up with a wonderful bedtime story
                    </p>
                </HelpPanel>
            }
            toolsWidth={300}
            content={<Chat sessionId={sessionId} />}
        />
    );
}
