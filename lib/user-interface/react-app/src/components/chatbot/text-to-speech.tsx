// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { useState } from "react";
import { Button } from "@cloudscape-design/components";

import { fetchAuthSession } from 'aws-amplify/auth';
import {
    PollyClient,
    SynthesizeSpeechCommand,
    SynthesizeSpeechCommandInput
} from "@aws-sdk/client-polly"

// Voice config: speech transcription and synthesis
const LANGUAGECODE = 'en-US'
const VOICEID = "Danielle"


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
    const [speaker, setSpeaker] = useState(false)

    const getPollyClient = async () => {
        const { credentials } = await fetchAuthSession();
        return new PollyClient({
            region: "us-east-1",
            credentials: credentials
        });
    };

    // Synthesize Speech
    async function synthesizeSpeech(text: string): Promise<void> {
        setSpeaker(true)
        try {
            console.log("Synthesize Speech", text);
            if (text == "") {
                console.warn('Empty text provided for speech synthesis');
                return;
            }

            const params: SynthesizeSpeechCommandInput = {
                Engine: "neural",
                LanguageCode: LANGUAGECODE,
                OutputFormat: "mp3",
                VoiceId: VOICEID,
                Text: text, // required
                TextType: 'text'
            };

            const command = new SynthesizeSpeechCommand(params);
            const pollyClient = await getPollyClient();
            const pollyRes = await pollyClient.send(command);

            if (!pollyRes.AudioStream) {
                throw new Error('No audio stream returned from Polly');
            }

            // Convert to Uint8Array
            const audioData = await pollyRes.AudioStream.transformToByteArray();

            const blob = new Blob(
                [audioData],
                { type: 'audio/mpeg' }
            );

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
            console.error('Error in speech synthesis:', error);
            setSpeaker(false)
            if (error instanceof Error) {
                throw new Error(`Speech synthesis failed: ${error.message}`);
            } else {
                throw new Error('Speech synthesis failed with unknown error');
            }
        }
    }

    return (
        <Button
            loading={speaker}
            iconName= "audio-full"
            variant="icon"
            onClick={() => synthesizeSpeech(props.text)}
        />
    );
}