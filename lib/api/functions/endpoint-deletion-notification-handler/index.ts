// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------

import { Logger } from "@aws-lambda-powertools/logger";
import type { Context } from "aws-lambda";
import { graphQlQuery } from "./graphql";

const logger = new Logger({ serviceName: "endpointDeletionNotifier" });

interface EndpointDeletionEvent {
    agentRuntimeId: string;
}

export const handler = async (event: EndpointDeletionEvent, context: Context): Promise<void> => {
    logger.info("Event", { event });

    const query = `
        mutation PublishEndpointsDeletedNotification {
            publishEndpointsDeletedNotification(agentRuntimeId: "${event.agentRuntimeId}") {
                agentRuntimeId
            }
        }
    `;

    await graphQlQuery(query);
};
