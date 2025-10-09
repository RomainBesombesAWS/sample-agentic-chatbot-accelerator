// -----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
//
// -----------------------------------------------------------------------

import { Button, Container, Header, SpaceBetween } from "@cloudscape-design/components";
import { useContext, useState } from "react";
import { AppContext } from "../../common/app-context";
import AgentCoreRuntimeCreatorWizard from "../wizard/agent-core-runtime-wizard";
import { AgentCoreRuntimeConfiguration } from "../wizard/types";

export interface AgentManagerProps {
    readonly toolsOpen: boolean;
}

export default function AgentCoreEndpointManager(props: AgentManagerProps) {
    const appContext = useContext(AppContext);
    const [showWizard, setShowWizard] = useState(false);

    const handleCreateAgent = (config: AgentCoreRuntimeConfiguration) => {
        console.log("Agent configuration:", config);
        setShowWizard(false);
        // TODO: Implement actual agent creation logic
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
                    />
                )}
            </SpaceBetween>
        </Container>
    );
}
