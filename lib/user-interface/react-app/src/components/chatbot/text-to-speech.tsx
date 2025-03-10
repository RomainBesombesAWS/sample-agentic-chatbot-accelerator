// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { useState, useContext } from "react";
import { Button } from "@cloudscape-design/components";
import { AppContext } from "../../common/app-context";

import { fetchAuthSession } from "aws-amplify/auth";
import {
    PollyClient,
    SynthesizeSpeechCommand,
    SynthesizeSpeechCommandInput,
} from "@aws-sdk/client-polly";

// Voice config: speech transcription and synthesis

/**
 * Props interface for the TextToSpeech component
 * @interface TextToSpeechProps
 * @property {string} text - The text content to be converted to speech
 */
export interface TextToSpeechProps {
    text: string;
}

export default function TextToSpeech(props: TextToSpeechProps) {
    // ===============================================================
    //                        Speech Synthesis
    // ===============================================================
    const appContext = useContext(AppContext);

    const [speaker, setSpeaker] = useState(false);

    const getPollyClient = async () => {
        const { credentials } = await fetchAuthSession();
        return new PollyClient({
            region: appContext?.aws_polly_region,
            credentials: credentials,
        });
    };

    // Synthesize Speech
    async function synthesizeSpeech(text: string): Promise<void> {
        //remove all text between XML tags
        const cleaned_text = text
            // Remove everything between and including specific XML tags
            .replace(/<[\w\s]*>.*?<\/[\w\s]*>/g, "")
            // Remove any self-closing tags
            .replace(/<[^>]*\/>/g, "")
            // Remove any remaining angle brackets
            .replace(/&lt;|&gt;/g, "")
            // Remove extra whitespace
            .replace(/\s+/g, " ")
            // Trim whitespace
            .trim();

        setSpeaker(true);
        try {
            console.log("Synthesize Speech", cleaned_text);
            if (cleaned_text == "") {
                console.warn("Empty text provided for speech synthesis");
                return;
            }

            const params: SynthesizeSpeechCommandInput = {
                Engine: appContext?.aws_polly_default_engine,
                LanguageCode: appContext?.aws_polly_default_languageCode,
                OutputFormat: "mp3",
                VoiceId: appContext?.aws_polly_default_voiceId,
                Text: cleaned_text, // required
                TextType: "text",
            };

            const command = new SynthesizeSpeechCommand(params);
            const pollyClient = await getPollyClient();
            const pollyRes = await pollyClient.send(command);

            if (!pollyRes.AudioStream) {
                throw new Error("No audio stream returned from Polly");
            }

            // Convert to Uint8Array
            const audioData = await pollyRes.AudioStream.transformToByteArray();

            const blob = new Blob([audioData], { type: "audio/mpeg" });

            // Create a new Audio element
            const audio = new Audio();
            const audioUrl = URL.createObjectURL(blob);
            audio.src = audioUrl;

            // Add event handlers
            audio.onended = () => {
                setSpeaker(false);
                URL.revokeObjectURL(audioUrl);
            };

            audio.onerror = () => {
                setSpeaker(false);
                URL.revokeObjectURL(audioUrl);
            };

            // Play the audio
            audio.play();
        } catch (error) {
            console.error("Error in speech synthesis:", error);
            setSpeaker(false);
            if (error instanceof Error) {
                throw new Error(`Speech synthesis failed: ${error.message}`);
            } else {
                throw new Error("Speech synthesis failed with unknown error");
            }
        }
    }

    return (
        <Button
            loading={speaker}
            iconName="audio-full"
            variant="icon"
            onClick={() => synthesizeSpeech(props.text)}
        />
    );
}
