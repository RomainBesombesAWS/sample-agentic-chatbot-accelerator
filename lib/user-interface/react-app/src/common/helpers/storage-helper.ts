/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    Utility methods for interacting with the browser's local storage
*/
import { Mode, applyMode } from "@cloudscape-design/global-styles";
import { NavigationPanelState } from "../types";

const PREFIX = "sample-app";
const THEME_STORAGE_NAME = `${PREFIX}-theme`;
const NAVIGATION_PANEL_STATE_STORAGE_NAME = `${PREFIX}-navigation-panel-state`;
const SELECTED_MODEL_STORAGE_NAME = `${PREFIX}-selected-model`;
const SELECTED_TEMPERATURE = `${PREFIX}-temperature`;
const SELECTED_MAX_TOKENS = `${PREFIX}-maxTokens`;
const USER_NAME = `${PREFIX}-userName`;
const INITIALS = `${PREFIX}-userInitials`;

export abstract class StorageHelper {
    /**
     * Retrieve the current theme from the local storage. If theme is not defined, Light mode is used.
     *
     * @returns website (dark or light)
     */
    static getTheme() {
        const value = localStorage.getItem(THEME_STORAGE_NAME) ?? Mode.Light;
        return value === Mode.Dark ? Mode.Dark : Mode.Light;
    }

    /**
     * Sets the specified theme in the local storage, applies it to the document and updates CSS
     *
     * @param theme Visual Mode from Cloudscape
     * @returns the theme
     */
    static applyTheme(theme: Mode) {
        localStorage.setItem(THEME_STORAGE_NAME, theme);
        applyMode(theme);

        document.documentElement.style.setProperty(
            "--app-color-scheme",
            theme === Mode.Dark ? "dark" : "light"
        );

        return theme;
    }

    /**
     * Get navigation panel from the local storage
     *
     * @returns The navigation panel
     */
    static getNavigationPanelState(): NavigationPanelState {
        const value =
            localStorage.getItem(NAVIGATION_PANEL_STATE_STORAGE_NAME) ??
            JSON.stringify({ collapsed: true });
        let state: NavigationPanelState | null = null;
        try {
            state = JSON.parse(value);
        } catch {
            state = {};
        }
        return state ?? {};
    }

    /**
     * Set the navigation state in local storage and returns it
     *
     * @param state An object representing the state of the navigation panel, not all properties are required (Partial)
     * @returns The updated panel state
     */
    static setNavigationPanelState(state: Partial<NavigationPanelState>) {
        const currentState = this.getNavigationPanelState();
        const newState = { ...currentState, ...state };
        const stateStr = JSON.stringify(newState);
        localStorage.setItem(NAVIGATION_PANEL_STATE_STORAGE_NAME, stateStr);

        return newState;
    }

    static getSelectedLLM() {
        const value =
            localStorage.getItem(SELECTED_MODEL_STORAGE_NAME) ??
            "anthropic.claude-3-haiku-20240307-v1:0";
        return value;
    }

    static setSelectedLLM(model: string) {
        localStorage.setItem(SELECTED_MODEL_STORAGE_NAME, model);
    }

    static getTemperature() {
        const value = localStorage.getItem(SELECTED_TEMPERATURE) ?? "0.7";
        return value;
    }

    static setTemperature(value: string) {
        localStorage.setItem(SELECTED_TEMPERATURE, value);
    }

    static getMaxTokens() {
        const value = localStorage.getItem(SELECTED_MAX_TOKENS) ?? "1500";
        return value;
    }

    static setMaxTokens(value: string) {
        // amazonq-ignore-next-line: this is the maximum number of tokens
        localStorage.setItem(SELECTED_MAX_TOKENS, value);
    }

    static getUserName() {
        const value = localStorage.getItem(USER_NAME) ?? "John Doe";
        return value;
    }

    static setUserName(value: string) {
        localStorage.setItem(USER_NAME, value);
    }

    static getUserInitials() {
        const value = localStorage.getItem(INITIALS) ?? "JD";
        return value;
    }

    static setUserInitials(value: string) {
        localStorage.setItem(INITIALS, value);
    }
}
