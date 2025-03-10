/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/

import { useRef, useState, useContext } from "react";
import { Button } from "@cloudscape-design/components";
import { AppContext } from "../../common/app-context";

// transcribe
import { fetchAuthSession } from "aws-amplify/auth";
import {
    TranscribeStreamingClient,
    StartStreamTranscriptionCommand,
    Alternative,
    AudioStream,
} from "@aws-sdk/client-transcribe-streaming";
import MicrophoneStream from "microphone-stream";
import { Buffer } from "buffer";
import process from "process";
window.global = window;
window.Buffer = Buffer;
window.process = process;

/**
 * Props interface for SpeechToText component
 * @interface SpeechToTextProps
 * @property {function} callback - Callback function that receives the transcribed text
 * @property {string} transcript - The transcribed text to pass to the callback
 */
export interface SpeechToTextProps {
    callback: (transcript: string) => void;
}

export default function SpeechToText(props: SpeechToTextProps) {
    // ===============================================================
    //                        Audio transcribe
    // ===============================================================
    const appContext = useContext(AppContext);

    // Audio recording variables
    const [recording, setRecording] = useState(false);
    const autoDownloadRecording = false;
    const stopSignalTranscribe = useRef<string>("true");
    // const inputRef = useRef<HTMLTextAreaElement>(null);

    // Function to show the stop button and hide the start button
    function record() {
        if (recording) {
            setRecording(false);
            stopTranscription();
        } else {
            setRecording(true);
            startTranscription();
        }
    }

    const getTranscribeClient = async () => {
        const { credentials } = await fetchAuthSession();
        return new TranscribeStreamingClient({
            region: appContext?.aws_transcribe_region,
            credentials: credentials,
        });
    };

    // start transcription
    async function startTranscription(): Promise<void> {
        console.log("Start Transcription");
        stopSignalTranscribe.current = "true";
        const stream: MediaStream = await window.navigator.mediaDevices.getUserMedia({
            video: false,
            audio: true,
        });

        // ---------------- recording  ----------------------------------------------------
        // Create a new MediaRecorder instance
        const mediaRecorder = new MediaRecorder(stream);

        // Create an array to store the recorded audio chunks
        const audioChunks: Blob[] = [];

        // Add event listeners to the MediaRecorder
        mediaRecorder.addEventListener("dataavailable", (event) => {
            audioChunks.push(event.data);
        });

        mediaRecorder.addEventListener("stop", () => {
            // Create a new Blob from the recorded audio chunks
            const audioBlob = new Blob(audioChunks, { type: "audio/wav" });

            // Do something with the recorded audio, e.g., save it to a file
            console.log("Recorded audio blob:", audioBlob);

            const downloadLink = document.createElement("a");
            downloadLink.style.display = "none";

            // Attach the audio blob to the anchor element
            document.body.appendChild(downloadLink);

            // Create a URL for the audio blob
            const url = URL.createObjectURL(audioBlob);
            console.log(url);
            downloadLink.setAttribute("href", url);
            downloadLink.setAttribute("download", "record.wav");

            // Trigger the download
            downloadLink.click();

            // Clean up
            document.body.removeChild(downloadLink);
            URL.revokeObjectURL(url);
        });

        // Start recording
        if (autoDownloadRecording) {
            mediaRecorder.start();
        }

        // ---------------- streaming  ----------------------------------------------------
        const microphoneStream = new MicrophoneStream();
        microphoneStream.setStream(stream);

        const audioContext = new AudioContext();
        const sampleRate = audioContext.sampleRate;
        console.log(`Microphone sample rate: ${sampleRate} Hz`);

        //* TRANSCRIBE CLIENT */
        const transcribeClient = await getTranscribeClient();

        const encodePCMChunk = (chunk: Buffer) => {
            const input = MicrophoneStream.toRaw(chunk);
            let offset = 0;
            const buffer = new ArrayBuffer(input.length * 2);
            const view = new DataView(buffer);
            for (let i = 0; i < input.length; i++, offset += 2) {
                let s = Math.max(-1, Math.min(1, input[i]));
                view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            }
            return Buffer.from(buffer);
        };

        let microphoneStreamChunkCounter = -1;
        const getAudioStream = async function* (): AsyncGenerator<AudioStream> {
            if (!microphoneStream) {
                throw new Error("Microphone stream is not initialized");
            }
            for await (const chunk of microphoneStream as unknown as AsyncIterable<Uint8Array>) {
                microphoneStreamChunkCounter = microphoneStreamChunkCounter + 1;
                if (microphoneStreamChunkCounter % 100 == 0) {
                    console.log("microphoneStreamChunkCounter", microphoneStreamChunkCounter);
                }
                const bufferChunk = Buffer.from(chunk.buffer);
                yield { AudioEvent: { AudioChunk: encodePCMChunk(bufferChunk) } };
            }
        };

        const command = new StartStreamTranscriptionCommand({
            LanguageCode: appContext?.aws_transcribe_default_languageCode,
            MediaEncoding: "pcm",
            MediaSampleRateHertz: sampleRate,
            AudioStream: getAudioStream(),
        });

        const response = await transcribeClient.send(command);
        console.log("transcribeClient response", response);

        console.log("start await");
        if (response.TranscriptResultStream) {
            let transcribeResultStreamEventCount = -1;
            for await (const event of response.TranscriptResultStream) {
                transcribeResultStreamEventCount = transcribeResultStreamEventCount + 1;
                if (transcribeResultStreamEventCount % 10 == 0) {
                    console.log(
                        "transcribeResultStreamEventCount",
                        transcribeResultStreamEventCount
                    );
                }
                if (stopSignalTranscribe.current == "false") {
                    break;
                }
                if (event.TranscriptEvent?.Transcript?.Results) {
                    const results = event.TranscriptEvent.Transcript.Results;
                    // Print all the possible transcripts
                    results.map((result) => {
                        if (!result.IsPartial) {
                            (result.Alternatives || []).map((alternative: Alternative) => {
                                if (alternative.Items) {
                                    const transcript = alternative.Items.map(
                                        (item) => item.Content
                                    ).join(" ");
                                    console.log(transcript);
                                    props.callback(transcript);
                                    // if (inputRef.current) {
                                    //     inputRef.current.value += ' ' + transcript;
                                    //     state.value = inputRef.current.value
                                    // }
                                }
                            });
                        }
                    });
                }
            }
        }
        setRecording(false);
        // ---------------- recording  ----------------------------------------------------
        if (mediaRecorder) {
            console.log("Stop Microphone Recording");
            mediaRecorder.stop();
        }

        // ---------------- streaming  ----------------------------------------------------
        if (transcribeClient) {
            console.log("Stop Transcribe Client");
            transcribeClient.destroy();
        }
        if (microphoneStream) {
            console.log("Stop Microphone Stream");
            microphoneStream.stop();
        }

        console.log("end of for await");
    }

    // stop transcription
    function stopTranscription() {
        console.log("Stop Transcription");
        stopSignalTranscribe.current = "false";
    }

    return (
        <Button
            iconName={recording ? "close" : "microphone"}
            variant={recording ? "primary" : undefined}
            onClick={record}
        >
            {recording ? "Recording" : "Microphone"}
        </Button>
    );
}
