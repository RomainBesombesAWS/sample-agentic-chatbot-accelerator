/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { Engine, LanguageCode as LCP, VoiceId } from "@aws-sdk/client-polly";
import { LanguageCode as LCT } from "@aws-sdk/client-transcribe-streaming";

export interface AppConfig {
    aws_project_region: string;
    aws_cognito_identity_pool_id: string;
    aws_user_pools_id: string;
    aws_user_pools_web_client_id: string;
    aws_polly_region: string;
    aws_polly_default_engine: Engine;
    aws_polly_default_languageCode: LCP;
    aws_polly_default_voiceId: VoiceId;
    aws_transcribe_region: string;
    aws_transcribe_default_languageCode: LCT;
    aws_bedrock_supported_models: Record<string, string>;
}

export type LoadingStatus = "pending" | "loading" | "finished" | "error";

export interface NavigationPanelState {
    collapsed?: boolean;
    collapsedSections?: Record<number, boolean>;
}
