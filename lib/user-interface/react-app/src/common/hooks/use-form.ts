/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { useCallback, useState } from "react";
import { Utils } from "../utils";

export interface UseFormProps<T> {
    initialValue: T | (() => T);
    validate: (form: T) => Record<string, string | string[]> | null;
}

/**
 * useForm
 *
 * A custom React hook for managing form state, validation, and updates.
 *
 * @template T The type of the form data object
 *
 * @param {UseFormProps<T>} props - The configuration options for the form
 * @param {T | (() => T)} props.initialValue - The initial value of the form data. Can be an object or a function that returns an object
 * @param {(form: T) => Record<string, string | string[]> | null} props.validate - A function to validate the form data
 *
 * @returns {Object} An object containing form state and utility functions
 * @returns {T} data - The current form data
 * @returns {(partial: Partial<T>, resetDirty?: boolean) => void} onChange - Function to update form data
 * @returns {Record<string, string | string[]>} errors - Object containing validation errors
 * @returns {() => boolean} validate - Function to manually trigger form validation
 */
export function useForm<T>(props: UseFormProps<T>) {
    const [initialProps] = useState(props);
    const [data, setData] = useState(() => {
        const value = Utils.isFunction(props.initialValue)
            ? props.initialValue()
            : props.initialValue;

        return {
            dirty: false,
            value,
        };
    });
    const [errors, setErrors] = useState<Record<string, string | string[]>>({});

    const validate = useCallback(() => {
        const errors = initialProps.validate(data.value);
        setErrors(errors ?? {});
        setData((current) => ({ ...current, dirty: true }));

        return errors === null || Object.keys(errors).length === 0;
    }, [data, initialProps]);

    const onChange = useCallback(
        (partial: Partial<T>, resetDirty = false) => {
            setData((current) => {
                let dirty = current.dirty;
                if (resetDirty) {
                    dirty = false;
                }

                const updatedData = {
                    ...current,
                    dirty,
                    value: { ...current.value, ...partial },
                };

                if (dirty) {
                    const errors = initialProps.validate(updatedData.value);
                    setErrors(errors ?? {});
                }

                return updatedData;
            });
        },
        [initialProps]
    );

    return { data: data.value, onChange, errors, validate };
}
