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

export default function Welcome() {
    const onFollow = useOnFollow();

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
                            description="Serverless Starter Pack"
                            actions={
                                <RouterButton
                                    iconAlign="right"
                                    iconName="contact"
                                    variant="primary"
                                    href="/chatbot/playground"
                                >
                                    Get started!
                                </RouterButton>
                            }
                        >
                            Home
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
                                Create bedtime stories with Amazon Bedrock
                            </Header>
                            <p>
                                Lorem Ipsum...
                            </p>
                        </Container>
                    </SpaceBetween>
                </ContentLayout>
            }
        />
    );
}
