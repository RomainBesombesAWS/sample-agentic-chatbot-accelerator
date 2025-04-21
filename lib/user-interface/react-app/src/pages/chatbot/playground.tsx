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
import { useTranslation } from "react-i18next";

export default function Playground() {
    const { sessionId } = useParams();
    const { t } = useTranslation("LOGOS");

    return (
        <BaseAppLayout
            info={
                <HelpPanel
                    header={<Header variant="h3">{t("CHATBOT.PLAYGROUND.USER_GUIDE_MSG")}</Header>}
                >
                    <p>{t("CHATBOT.PLAYGROUND.HELP_MSG")}</p>
                </HelpPanel>
            }
            toolsWidth={300}
            maxContentWidth={10000}
            content={<Chat sessionId={sessionId} />}
        />
    );
}
