/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { generateClient } from "aws-amplify/api";
import { AppContext } from "../../common/app-context";
import { useState, useContext, useEffect } from "react";
import { Alert, Select, FormField } from "@cloudscape-design/components";
import { getPredefinedQuestions as getPredefinedQuestionsQuery } from "../../graphql/queries";
import { Utils } from "../../common/utils";

/**
 * Props interface for Athena Result component
 * @interface PredefinedQuestions
 * @property {(value: string) => Promise<void>} handleSendMessage - callback function for message handling
 */
export interface PredefinedQuestionsProps {
    handleSendMessage: (value: string) => Promise<void>;
}

export default function PredefinedQuestions(props: PredefinedQuestionsProps) {
    // props: PredefinedQuestionsProps
    const appContext = useContext(AppContext);
    const [globalError, setGlobalError] = useState<string | undefined>(undefined);
    const apiClient = generateClient();

    const [listOfQuestions, setListOfQuestions] = useState<string[]>([]);
    const [isLoading, setIsLoading] = useState<boolean>(false);

    const getPredefinedQuestions = async () => {
        if (!appContext) return;
        setIsLoading(false);
        try {
            setGlobalError(undefined);
            const result = await apiClient.graphql({
                query: getPredefinedQuestionsQuery,
                variables: {},
            });
            const resultPredefinedQuestions = result.data.getPredefinedQuestions || [];
            console.log("resultPredefinedQuestions", resultPredefinedQuestions);
            setListOfQuestions(resultPredefinedQuestions);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
            setGlobalError(Utils.getErrorMessage(error));
        }
        setIsLoading(false);
    };

    useEffect(() => {
        console.log("List of Predefined Questions initialized.");
        if (!appContext) return;
        getPredefinedQuestions();
    }, []);

    return (
        <div>
            {globalError && (
                <Alert
                    i18nStrings={{
                        errorIconAriaLabel: "Error",
                    }}
                    type="error"
                    header="Unable to load the configurations."
                >
                    {globalError}
                </Alert>
            )}
            {!isLoading && (
                <FormField label={undefined}>
                    <Select
                        selectedOption={null}
                        onChange={({ detail }) => {
                            if (detail.selectedOption?.label && detail.selectedOption?.value) {
                                props.handleSendMessage(detail.selectedOption.value);
                            }
                        }}
                        placeholder="Predefined Questions"
                        options={listOfQuestions.map((q) => ({ label: q, value: q }))}
                    />
                </FormField>
            )}
        </div>
    );
}
