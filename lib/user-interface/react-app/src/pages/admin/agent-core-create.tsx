// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------
import { BreadcrumbGroup } from "@cloudscape-design/components";
import { generateClient } from "aws-amplify/api";
import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CHATBOT_NAME } from "../../common/constants";
import useOnFollow from "../../common/hooks/use-on-follow";
import BaseAppLayout from "../../components/base-app-layout";
import AgentCoreRuntimeCreatorWizard from "../../components/wizard/agent-core-runtime-wizard";
import { AgentCoreRuntimeConfiguration } from "../../components/wizard/types";
import { createAgentCoreRuntime as createAgentCoreRuntimeMut } from "../../graphql/mutations";
import { receiveUpdateNotification } from "../../graphql/subscriptions";

export default function AgentCoreCreatePage() {
    const onFollow = useOnFollow();
    const navigate = useNavigate();
    const location = useLocation();
    const [isCreating, setIsCreating] = useState(false);

    const apiClient = generateClient();

    // Get initial data from location state (for new version creation)
    const initialData = location.state?.initialData as
        | Partial<AgentCoreRuntimeConfiguration>
        | undefined;

    const handleCreateAgent = useCallback(
        async (config: AgentCoreRuntimeConfiguration) => {
            setIsCreating(true);
            try {
                const { agentName, ...configValues } = config;
                await apiClient.graphql({
                    query: createAgentCoreRuntimeMut,
                    variables: {
                        agentName: config.agentName,
                        configValue: JSON.stringify(configValues),
                    },
                });

                // Subscribe to update notification
                const subscription = apiClient
                    .graphql({
                        query: receiveUpdateNotification,
                        variables: { agentName: config.agentName },
                    })
                    .subscribe({
                        next: () => {
                            subscription.unsubscribe();
                        },
                        error: (error) => {
                            console.error("Subscription error:", error);
                            subscription.unsubscribe();
                        },
                    });

                // Navigate back to the agent manager
                navigate("/agent-core");
            } catch (error) {
                console.error("Failed to create agent:", error);
            } finally {
                setIsCreating(false);
            }
        },
        [apiClient, navigate],
    );

    const handleCancel = useCallback(() => {
        navigate("/agent-core");
    }, [navigate]);

    return (
        <BaseAppLayout
            contentType="wizard"
            breadcrumbs={
                <BreadcrumbGroup
                    onFollow={onFollow}
                    items={[
                        {
                            text: CHATBOT_NAME,
                            href: "/",
                        },
                        {
                            text: "AgentCore Manager",
                            href: "/agent-core",
                        },
                        {
                            text: initialData?.agentName
                                ? `New Version: ${initialData.agentName}`
                                : "Create Agent",
                            href: "/agent-core/create",
                        },
                    ]}
                />
            }
            content={
                <AgentCoreRuntimeCreatorWizard
                    onSubmit={handleCreateAgent}
                    onCancel={handleCancel}
                    isCreating={isCreating}
                    initialData={initialData}
                />
            }
        />
    );
}
