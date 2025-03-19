// -------------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// -------------------------------------------------------------------------
import { bedrock } from "@cdklabs/generative-ai-cdk-constructs";
import { Construct } from "constructs";
import { SystemConfig } from "../shared/types";
import { generatePrefix } from "../shared/utils";
import { Shared } from "../shared";
import { GuardrailParameters } from "../shared/types";

/**
 * Properties for the Guardrail construct. This interface defines the required properties
 * needed to create a Guardrail instance that performs basic guardrails for RAG by enabling
 * grounding and relevance checks.
 * @interface GuardrailProps
 * @property {SystemConfig} config - System configuration object containing prefix and other settings
 * @property {Shared} shared - Shared resources object containing common infrastructure components
 * @property {GuardrailParameters} guardrailParameters - Parameters for configuring the guardrail including thresholds and version
 * @property {string} name - Unique identifier name for the guardrail instance
 */

interface GuardrailProps {
    readonly config: SystemConfig;
    readonly shared: Shared;
    readonly guardrailParameters: GuardrailParameters;
    readonly name: string;
}
// defaultRagGuardrail
export class Guardrail extends Construct {
    public readonly guardrail: bedrock.Guardrail;

    constructor(scope: Construct, id: string, props: GuardrailProps) {
        super(scope, id);

        const prefix = generatePrefix(this, props.config.prefix);

        this.guardrail = new bedrock.Guardrail(this, `${props.name}`, {
            name: `${prefix}-${props.name}`,
            description:
                "Perform basic guardrails for RAG by enabling grounding check and relevance check.",
        });

        this.guardrail.addContextualGroundingFilter({
            type: bedrock.ContextualGroundingFilterType.GROUNDING,
            threshold: props.guardrailParameters.groundingThreshold,
        });
        this.guardrail.addContextualGroundingFilter({
            type: bedrock.ContextualGroundingFilterType.RELEVANCE,
            threshold: props.guardrailParameters.relevanceThreshold,
        });

        this.guardrail.createVersion(props.guardrailParameters.version);
    }
}
