/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    ...
*/
import { generateClient } from "aws-amplify/api";
import {
    Box,
    SpaceBetween,
    Table,
    Pagination,
    Button,
    TableProps,
    Header,
    CollectionPreferences,
    Modal,
    Alert,
} from "@cloudscape-design/components";
import { DateTime } from "luxon";
import { useState, useEffect, useContext, useCallback } from "react";
import { Link } from "react-router-dom";
import { v4 as uuidv4 } from "uuid";
import { useCollection } from "@cloudscape-design/collection-hooks";
import { AppContext } from "../../common/app-context";
import RouterButton from "../wrappers/router-button";
import { Session } from "../../API";
import { Utils } from "../../common/utils";
import { listSessions as listSessionQuery } from "../../graphql/queries";
import {
    deleteSession as deleteSessionMut,
    deleteUserSessions as deleteUserSessionsMut,
} from "../../graphql/mutations";
import { useTranslation } from 'react-i18next';

export interface SessionsProps {
    readonly toolsOpen: boolean;
}

export default function Sessions(props: SessionsProps) {
    const appContext = useContext(AppContext);
    const [sessions, setSessions] = useState<Session[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedItems, setSelectedItems] = useState<Session[]>([]);
    const [preferences, setPreferences] = useState({ pageSize: 20 });
    const [showModalDelete, setShowModalDelete] = useState(false);
    const [deleteAllSessions, setDeleteAllSessions] = useState(false);
    const [globalError, setGlobalError] = useState<string | undefined>(
        undefined
    );

    const { t } = useTranslation("LOGOS");

    const { items, collectionProps, paginationProps } = useCollection(
        sessions,
        {
            filtering: {
                empty: (
                    <Box
                        margin={{ vertical: "xs" }}
                        textAlign="center"
                        color="inherit"
                    >
                        <SpaceBetween size="m">
                            <b>{t("CHATBOT.SESSIONS.EMPTY_MSG")}</b>
                        </SpaceBetween>
                    </Box>
                ),
            },
            pagination: { pageSize: preferences.pageSize },
            sorting: {
                defaultState: {
                    sortingColumn: {
                        sortingField: "startTime",
                    },
                    isDescending: true,
                },
            },
            selection: {},
        }
    );

    const listSessions = useCallback(async () => {
        if (!appContext) return;

        const apiClient = generateClient();
        try {
            setGlobalError(undefined);
            const result = await apiClient.graphql({
                query: listSessionQuery,
            });
            setSessions(result.data!.listSessions);
        } catch (error) {
            console.log(Utils.getErrorMessage(error));
            setGlobalError(Utils.getErrorMessage(error));
            setSessions([]);
        }
    }, [appContext]);

    useEffect(() => {
        if (!appContext) return;

        (async () => {
            setIsLoading(true);
            await listSessions();
            setIsLoading(false);
        })();
    }, [appContext, listSessions, props.toolsOpen]);

    const deleteSelectedSessions = async () => {
        if (!appContext) return;

        setIsLoading(true);
        const apiClient = generateClient();
        await Promise.all(
            selectedItems.map((s) =>
                apiClient.graphql({
                    query: deleteSessionMut,
                    variables: { id: s.id },
                })
            )
        );
        await listSessions();
        setIsLoading(false);
        setShowModalDelete(false);
    };

    const deleteUserSessions = async () => {
        if (!appContext) return;

        setIsLoading(true);
        const apiClient = generateClient();
        await apiClient.graphql({ query: deleteUserSessionsMut });
        await listSessions();
        setIsLoading(false);
        setDeleteAllSessions(false);
    };

    return (
        <>
            <Modal
                onDismiss={() => setShowModalDelete(false)}
                visible={showModalDelete}
                footer={
                    <Box float="right">
                        <SpaceBetween direction="horizontal" size="xs">
                            {" "}
                            <Button
                                variant="link"
                                onClick={() => setShowModalDelete(false)}
                            >
                                {t("CHATBOT.SESSIONS.CANCEL_BUTTON")}
                            </Button>
                            <Button
                                variant="primary"
                                onClick={deleteSelectedSessions}
                            >
                                {t("CHATBOT.SESSIONS.OK_BUTTON")}
                            </Button>
                        </SpaceBetween>{" "}
                    </Box>
                }
                header={
                    "Delete session" + (selectedItems.length > 1 ? "s" : "")
                }
            >
                {t("CHATBOT.SESSIONS.DELETE_MSG")}{" "}
                {selectedItems.length == 1
                    ? `session ${selectedItems[0].id}?`
                    : `${selectedItems.length} sessions?`}
            </Modal>
            <Modal
                onDismiss={() => setDeleteAllSessions(false)}
                visible={deleteAllSessions}
                footer={
                    <Box float="right">
                        <SpaceBetween direction="horizontal" size="xs">
                            {" "}
                            <Button
                                variant="link"
                                onClick={() => setDeleteAllSessions(false)}
                            >
                                {t("CHATBOT.SESSIONS.CANCEL_BUTTON")}
                            </Button>
                            <Button
                                variant="primary"
                                onClick={deleteUserSessions}
                                >
                                {t("CHATBOT.SESSIONS.OK_BUTTON")}
                            </Button>
                        </SpaceBetween>{" "}
                    </Box>
                }
                header={"Delete all sessions"}
            >
                {`${t("CHATBOT.SESSIONS.DELETE_MSG")} ${sessions.length} sessions?`}
            </Modal>
            {globalError && (
                <Alert
                    statusIconAriaLabel="Error"
                    type="error"
                    header="Unable to load the sessions."
                >
                    {globalError}
                </Alert>
            )}
            <Table
                {...collectionProps}
                variant="full-page"
                items={items}
                onSelectionChange={({ detail }) => {
                    console.log(detail);
                    setSelectedItems(detail.selectedItems);
                }}
                selectedItems={selectedItems}
                selectionType="multi"
                trackBy="id"
                empty={
                    <Box
                        margin={{ vertical: "xs" }}
                        textAlign="center"
                        color="inherit"
                    >
                        <SpaceBetween size="m">
                            <b>{t("CHATBOT.SESSIONS.EMPTY_MSG")}</b>
                        </SpaceBetween>
                    </Box>
                }
                ariaLabels={{
                    selectionGroupLabel: "Items selection",
                    allItemsSelectionLabel: ({ selectedItems }) =>
                        `${selectedItems.length} ${
                            selectedItems.length === 1 ? "item" : "items"
                        } selected`,
                    // @ts-expect-error no-unused-var
                    itemSelectionLabel: (e, item) => item.title!,
                }}
                pagination={<Pagination {...paginationProps} />}
                loadingText="Loading history"
                loading={isLoading}
                resizableColumns
                stickyHeader={true}
                preferences={
                    <CollectionPreferences
                        onConfirm={({ detail }) =>
                            setPreferences({ pageSize: detail.pageSize ?? 20 })
                        }
                        title="Preferences"
                        confirmLabel="Confirm"
                        cancelLabel="Cancel"
                        preferences={preferences}
                        pageSizePreference={{
                            title: "Page size",
                            options: [
                                { value: 10, label: "10" },
                                { value: 20, label: "20" },
                                { value: 50, label: "50" },
                            ],
                        }}
                    />
                }
                header={
                    <Header
                        description="List of past sessions"
                        variant="awsui-h1-sticky"
                        actions={
                            <SpaceBetween
                                direction="horizontal"
                                size="m"
                                alignItems="center"
                            >
                                <RouterButton
                                    iconName="add-plus"
                                    href={`/${uuidv4()}`}
                                    variant="inline-link"
                                >
                                    {t("CHATBOT.SESSIONS.NEW_BUTTON")}
                                </RouterButton>
                                <Button
                                    iconAlt="Refresh list"
                                    iconName="refresh"
                                    variant="inline-link"
                                    onClick={() => listSessions()}
                                    >
                                    {t("CHATBOT.SESSIONS.REFRESH")}
                                </Button>
                                <Button
                                    disabled={selectedItems.length == 0}
                                    iconAlt="Delete"
                                    iconName="remove"
                                    variant="inline-link"
                                    onClick={() => {
                                        if (selectedItems.length > 0)
                                            setShowModalDelete(true);
                                    }}
                                    >
                                    {t("CHATBOT.SESSIONS.DELETE")}
                                </Button>
                                <Button
                                    iconAlt="Delete all sessions"
                                    iconName="delete-marker"
                                    variant="inline-link"
                                    onClick={() => setDeleteAllSessions(true)}
                                >
                                    {t("CHATBOT.SESSIONS.DELETE_ALL_MSG")}
                                </Button>
                            </SpaceBetween>
                        }
                    >
                        {t("CHATBOT.SESSIONS.PAGE_TITLE")}
                    </Header>
                }
                columnDefinitions={
                    [
                        {
                            id: "title",
                            header: "Title",
                            sortingField: "title",
                            width: 600,
                            cell: (e) => (
                                <Link to={`/${e.id}`}>
                                    {e.title}
                                </Link>
                            ),
                            isRowHeader: true,
                        },
                        {
                            id: "startTime",
                            header: "Time",
                            sortingField: "startTime",
                            width: 200,
                            cell: (e: Session) =>
                                DateTime.fromISO(
                                    new Date(e.startTime).toISOString()
                                ).toLocaleString(DateTime.DATETIME_SHORT),
                            sortingComparator: (a, b) => {
                                return (
                                    new Date(b.startTime).getTime() -
                                    new Date(a.startTime).getTime()
                                );
                            },
                        },
                        {
                            "id": "configurationName",
                            header: "Configuration",
                            cell: (e) => e.configuration?.id,
                        }
                    ] as TableProps.ColumnDefinition<Session>[]
                }
            />
        </>
    );
}
