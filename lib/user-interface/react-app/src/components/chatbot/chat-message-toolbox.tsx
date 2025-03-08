// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { generateClient } from "aws-amplify/api";
import { useState } from "react";
import {
    ButtonGroup,
    SpaceBetween,
    Button,
    FormField,
    Textarea,
    Container,
    StatusIndicator,
} from "@cloudscape-design/components";
import { ChatBotHistoryItem } from "./types";
import { publishFeedback as publishFeedbackMut } from "../../graphql/mutations";
<<<<<<< HEAD

import { fetchAuthSession } from "aws-amplify/auth";
import {
    PollyClient,
    SynthesizeSpeechCommand,
    SynthesizeSpeechCommandInput,
} from "@aws-sdk/client-polly";
=======
import TextToSpeech from "./text-to-speech"
>>>>>>> ee09922 (🔧 separate text to speech)

export interface MessageToolboxProps {
    message: ChatBotHistoryItem;
    sessionId: string;
}

<<<<<<< HEAD
// Voice config: speech transcription and synthesis
const LANGUAGECODE = "en-US";
const VOICEID = "Danielle";

=======
>>>>>>> ee09922 (🔧 separate text to speech)
export default function MessageToolbox(props: MessageToolboxProps) {
    // ===============================================================
    //                        Feedback
    // ===============================================================
    const client = generateClient();

    const [sentiment, setSentiment] = useState(props.message?.feedback?.sentiment || "");
    const [notes, setNotes] = useState(props.message?.feedback?.notes || "");
    const [showNotes, setShowNotes] = useState(false);

    const saveSentiment = (new_sentiment: string) => {
        console.log("@saveSentiment start");
        if (!props.message.feedback) {
            props.message.feedback = { sentiment: "", notes: "" };
        }

        props.message.feedback.sentiment = new_sentiment;
        publishFeedback();
        console.log("@saveSentiment successful");
    };

    const saveNotes = async () => {
        console.log("@saveNotes start");

        // Ensure feedback object exists
        if (!props.message.feedback) {
            props.message.feedback = { sentiment: "", notes: "" };
        }

        // Update the message object directly
        props.message.feedback.notes = notes;

        publishFeedback();
        console.log("@saveNotes successful");
    };

    const publishFeedback = async () => {
        console.log("@publishFeedback start");
        let mutationSuccesful = false;

        try {
            const response = await client.graphql({
                query: publishFeedbackMut,
                variables: {
                    feedback: JSON.stringify({ ...props.message.feedback }),
                    messageId: props.message.messageId,
                    messageType: props.message.type,
                    sessionId: props.sessionId,
                },
            });

            mutationSuccesful = response.data.publishFeedback;

            if (!mutationSuccesful) {
                console.error("Feedback sentiment sending failed");
            }
        } catch (err) {
            console.error("Mutation error:", err);
        }
        console.log("@publishFeedback succesful");
    };

<<<<<<< HEAD
    // ===============================================================
    //                        Speech Synthesis
    // ===============================================================
    const [speaker, setSpeaker] = useState(false);

    const getPollyClient = async () => {
        const { credentials } = await fetchAuthSession();
        return new PollyClient({
            region: "us-east-1",
            credentials: credentials,
        });
    };

    // Synthesize Speech
    async function synthesizeSpeech(text: string): Promise<void> {
        setSpeaker(true);
        try {
            console.log("Synthesize Speech", text);
            if (text == "") {
                console.warn("Empty text provided for speech synthesis");
                return;
            }

            const params: SynthesizeSpeechCommandInput = {
                Engine: "neural",
                LanguageCode: LANGUAGECODE,
                OutputFormat: "mp3",
                VoiceId: VOICEID,
                Text: text, // required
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
        <SpaceBetween size="s">
            <ButtonGroup
                onItemClick={({ detail }) => {
                    ["showFeedbackToggle"].includes(detail.id) && setShowNotes((state) => !state);

                    if (["like", "dislike"].includes(detail.id)) {
                        const new_sentiment = detail.pressed ? detail.id : "";
                        setShowNotes(true);
                        setSentiment(new_sentiment);
                        saveSentiment(new_sentiment);
                    }
                    if (["speakerToggle"].includes(detail.id)) {
                        synthesizeSpeech(props.message.content);
                    }
                }}
                ariaLabel="Chat actions"
                items={[
                    {
                        type: "group",
                        text: "Vote",
                        items: [
                            {
                                type: "icon-toggle-button",
                                id: "like",
                                iconName: "thumbs-up",
                                pressedIconName: "thumbs-up-filled",
                                text: "Like",
                                pressed: sentiment === "like",
                            },
                            {
                                type: "icon-toggle-button",
                                id: "dislike",
                                iconName: "thumbs-down",
                                pressedIconName: "thumbs-down-filled",
                                text: "Dislike",
                                pressed: sentiment === "dislike",
                            },
                            {
                                type: "icon-button",
                                id: "showFeedbackToggle",
                                iconName: showNotes ? "angle-up" : "angle-down",
                                text: "Additional Feedback",
                            },
                        ],
                    },
                    {
                        type: "group",
                        text: "copy",
                        items: [
                            {
                                type: "icon-button",
                                id: "copy",
                                iconName: "copy",
                                text: "Copy",
                                popoverFeedback: (
                                    <StatusIndicator type="success">Message copied</StatusIndicator>
                                ),
                            },
                        ],
                    },
                    {
                        type: "group",
                        text: "audio",
                        items: [
                            {
                                type: "icon-button",
                                id: "speakerToggle",
                                loading: speaker,
                                iconName: "audio-full",
                                text: "Start Speaker",
                                popoverFeedback: (
                                    <StatusIndicator type="success">
                                        "Speaker Started"
                                    </StatusIndicator>
                                ),
                            },
                        ],
                    },
                ]}
                variant="icon"
            />
            {showNotes && (
=======

    return (
        <SpaceBetween size="s">
            <SpaceBetween direction="horizontal" size="s">
                <ButtonGroup
                    onItemClick={({ detail }) => {
                        ["showFeedbackToggle"].includes(detail.id) &&
                            setShowNotes((state) => !state);

                        if (["like", "dislike"].includes(detail.id)) {
                            const new_sentiment = detail.pressed ? detail.id : ""
                            setShowNotes(true);
                            setSentiment(new_sentiment);
                            saveSentiment(new_sentiment);
                        };
                        if (detail.id === "copy") {
                            navigator.clipboard.writeText(props.message.content)
                                .catch(err => {
                                    console.error('Failed to copy text: ', err);
                                });
                        }
                    }}
                    ariaLabel="Chat actions"
                    items={[
                        {
                            type: "group",
                            text: "Vote",
                            items: [
                                {
                                    type: "icon-toggle-button",
                                    id: "like",
                                    iconName: "thumbs-up",
                                    pressedIconName: "thumbs-up-filled",
                                    text: "Like",
                                    pressed: sentiment === "like"
                                },
                                {
                                    type: "icon-toggle-button",
                                    id: "dislike",
                                    iconName: "thumbs-down",
                                    pressedIconName: "thumbs-down-filled",
                                    text: "Dislike",
                                    pressed: sentiment === "dislike"
                                },
                                {
                                    type: "icon-button",
                                    id: "showFeedbackToggle",
                                    iconName: showNotes ? "angle-up" : "angle-down",
                                    text: "Additional Feedback",
                                }
                            ]
                        },
                        {
                            type: "group",
                            text: "copy",
                            items: [
                                {
                                    type: "icon-button",
                                    id: "copy",
                                    iconName: "copy",
                                    text: "Copy",
                                    popoverFeedback: (
                                        <StatusIndicator type="success">
                                            Message copied
                                        </StatusIndicator>
                                    )
                                }
                            ]
                        },
                    ]}
                    variant="icon"
                />
                <TextToSpeech text={props.message.content} />
            </SpaceBetween>
            {showNotes &&
>>>>>>> ee09922 (🔧 separate text to speech)
                <SpaceBetween size="s" direction="horizontal">
                    <Container>
                        <FormField
                            label={
                                <span>
                                    Additional notes - <i>optional</i>
                                </span>
                            }
                            stretch={true}
                            constraintText="Do not disclose any personal, commercially sensitive, or confidential information."
                        >
                            <Textarea
                                value={notes}
                                onChange={({ detail }) => setNotes(detail.value)}
                            />
                        </FormField>
                    </Container>
                    <SpaceBetween size="s" direction="vertical">
                        <Button
                            iconName="close"
                            variant="icon"
                            onClick={() => {
                                setShowNotes(false);
                            }}
                        />
                        <Button
                            iconName="send"
                            variant="icon"
                            onClick={() => {
                                setShowNotes(false);
                                saveNotes();
                            }}
                        />
                    </SpaceBetween>
                </SpaceBetween>
            )}
        </SpaceBetween>
    );
}
