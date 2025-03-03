/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import BaseAppLayout from "../components/base-app-layout";

import {
    BreadcrumbGroup,
    Container,
    ContentLayout,
    Header,
    SpaceBetween,
} from "@cloudscape-design/components";
import useOnFollow from "../common/hooks/use-on-follow";
import { CHATBOT_NAME } from "../common/constants";
import RouterButton from "../components/wrappers/router-button";
import { useTranslation } from 'react-i18next';


export default function Welcome() {
    const onFollow = useOnFollow();
    const { t } = useTranslation("LOGOS");

    return (
        <BaseAppLayout
            breadcrumbs={
                <BreadcrumbGroup
                    onFollow={onFollow}
                    items={[
                        {
                            text: CHATBOT_NAME,
                            href: "/",
                        },
                    ]}
                />
            }
            content={
                <ContentLayout
                    header={
                        <Header
                            variant="h1"
                            data-locator="welcome-header"
                            description="Logos"
                            actions={
                                <RouterButton
                                    iconAlign="right"
                                    iconName="contact"
                                    variant="primary"
                                    href="/chatbot/playground"
                                >
                                    {t("COMMON.INFO.GET_STARTED_MSG")}
                                </RouterButton>
                            }
                        >
                            {t("COMMON.INFO.HOME_BUTTON")}
                        </Header>
                    }
                >
                    {" "}
                    <SpaceBetween size="l">
                        <Container
                            media={{
                                content: (
                                    <img
                                        src="/images/amazon-bedrock.png"
                                        alt="placeholder"
                                    />
                                ),
                                width: 250,
                                position: "side",
                            }}
                        >
                            <Header
                                variant="h1"
                                description="AWS Generative AI Innovation Center"
                            >
                                {t("COMMON.INFO.APP_DESCRIPTION")}
                            </Header>
                            <p>
                                {t("COMMON.INFO.DUMMY_MSG")}
                            </p>
                        </Container>
                    </SpaceBetween>
                </ContentLayout>
            }
        />
    );
}
