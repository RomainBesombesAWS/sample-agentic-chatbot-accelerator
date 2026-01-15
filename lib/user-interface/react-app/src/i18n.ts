/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

i18n.use(initReactI18next).init({
    resources: {
        en: {
            LOGOS: {
                "CHATBOT.CONFIGURATION.NEW_BUTTON": "New configuration",
                "CHATBOT.CONFIGURATION.REFRESH_BUTTON": "Refresh",
                "CHATBOT.CONFIGURATION.VIEW_BUTTON": "View",
                "CHATBOT.CONFIGURATION.DELETE_BUTTON": "Delete",
                "CHATBOT.CONFIGURATION.NO_MATCH_MSG": "No matching configurations found",
                "CHATBOT.CONFIGURATION.CANCEL_BUTTON": "Cancel",
                "CHATBOT.CONFIGURATION.OK_BUTTON": "OK",
                "CHATBOT.CONFIGURATION.SAVE_BUTTON": "Create",
                "CHATBOT.CONFIGURATION.EMPTY_MSG": "No configurations",
                //
                "CHATBOT.SESSIONS.CANCEL_BUTTON": "Cancel",
                "CHATBOT.SESSIONS.OK_BUTTON": "OK",
                "CHATBOT.SESSIONS.DELETE_MSG": "Do you want to delete",
                "CHATBOT.SESSIONS.DELETE_ALL_MSG": "Delete all sessions",
                "CHATBOT.SESSIONS.PAGE_TITLE": "Session History",
                "CHATBOT.SESSIONS.EMPTY_MSG": "No sessions",
                "CHATBOT.SESSIONS.NEW_BUTTON": "New session",
                "CHATBOT.SESSIONS.REFRESH": "Refresh",
                "CHATBOT.SESSIONS.DELETE": "Delete",
                //
                "CHATBOT.PLAYGROUND.USER_GUIDE_MSG": "Agent Chat Guide",
                "CHATBOT.PLAYGROUND.HELP_GETTING_STARTED_TITLE": "Getting Started",
                "CHATBOT.PLAYGROUND.HELP_GETTING_STARTED_1":
                    "Select an Agent Runtime from the dropdown to connect to an AI agent",
                "CHATBOT.PLAYGROUND.HELP_GETTING_STARTED_2":
                    "Choose an Endpoint to specify which deployment to use",
                "CHATBOT.PLAYGROUND.HELP_GETTING_STARTED_3":
                    "Type your question in the input box and press Enter or click Send",
                "CHATBOT.PLAYGROUND.HELP_FEATURES_TITLE": "Features",
                "CHATBOT.PLAYGROUND.HELP_FEATURES_1":
                    "New Thread (+): Click the + icon above to start a fresh conversation",
                "CHATBOT.PLAYGROUND.HELP_FEATURES_2":
                    "Feedback: Use thumbs up/down to rate responses",
                "CHATBOT.PLAYGROUND.HELP_TIPS_TITLE": "Tips",
                "CHATBOT.PLAYGROUND.HELP_TIPS_1":
                    "Runtime selection is locked once a conversation starts",
                "CHATBOT.PLAYGROUND.HELP_TIPS_2":
                    "Use 'User Sessions' in the sidebar to view past conversations",
                "CHATBOT.PLAYGROUND.HELP_TIPS_3":
                    "Agents may use tools to fetch data, search knowledge bases, or perform actions",
                "CHATBOT.PLAYGROUND.VIEW_CHUNK_MSG": "View",
                "CHATBOT.PLAYGROUND.LOADING_MSG": "Loading session",
                "CHATBOT.PLAYGROUND.NEW_THREAD_MSG": "New Thread",
                //
                "COMMON.INFO.GET_STARTED_MSG": "Get started!",
                "COMMON.INFO.DUMMY_MSG": "Lorem Ipsum...",
                "COMMON.INFO.HOME_BUTTON.": "Home",
                "COMMON.INFO.LOADING_MSG": "Loading",
                "COMMON.INFO.CANCEL_BUTTON": "Cancel",
                "COMMON.INFO.APP_DESCRIPTION": "Agentic Chatbot Accelerator...",
                "COMMON.ERRORS.LOAD_ERROR_MSG": "Error loading configuration from",
                "COMMON.ERRORS.NOT_FOUND_MSG": "The page you are looking for does not exist.",
            },
        },
    },
    lng: "en", // default language
    fallbackLng: "en",
    interpolation: {
        escapeValue: false,
    },
});

export default i18n;
