// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------

import { Button, Container, Header, SpaceBetween } from "@cloudscape-design/components";
// import { useContext, useState } from "react";
import { useState } from "react";
// import { AppContext } from "../../common/app-context";
import { generateClient } from "aws-amplify/api";
import { createAgentCoreRuntime as createAgentCoreRuntimeMut } from "../../graphql/mutations";
import AgentCoreRuntimeCreatorWizard from "../wizard/agent-core-runtime-wizard";
import { AgentCoreRuntimeConfiguration } from "../wizard/types";

export interface AgentManagerProps {
    readonly toolsOpen: boolean;
}

export default function AgentCoreEndpointManager(props: AgentManagerProps) {
    console.log(props);
    // const appContext = useContext(AppContext);
    const [showWizard, setShowWizard] = useState(false);
    const [isCreating, setIsCreating] = useState(false);

    const apiClient = generateClient();

    const handleCreateAgent = async (config: AgentCoreRuntimeConfiguration) => {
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

            setShowWizard(false);
            // TODO: Add fetchAgents() call when agent listing is implemented
        } catch (error) {
            console.error("Failed to create agent:", error);
        } finally {
            setIsCreating(false);
        }
    };

    return (
        <Container header={<Header variant="h2">Agent Core Runtime Manager</Header>}>
            <SpaceBetween direction="vertical" size="l">
                <Button variant="primary" onClick={() => setShowWizard(true)}>
                    Create New Agent
                </Button>

                {showWizard && (
                    <AgentCoreRuntimeCreatorWizard
                        onSubmit={handleCreateAgent}
                        onCancel={() => setShowWizard(false)}
                        isCreating={isCreating}
                    />
                )}
            </SpaceBetween>
        </Container>
    );
}
