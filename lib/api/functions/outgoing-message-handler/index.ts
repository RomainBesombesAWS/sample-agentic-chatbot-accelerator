/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
*/
import type {
    Context,
    SQSBatchResponse,
    SQSEvent,
    SQSRecord,
} from "aws-lambda";
import {
    BatchProcessor,
    EventType,
    processPartialResponse,
} from "@aws-lambda-powertools/batch";
import { Logger } from "@aws-lambda-powertools/logger";
import { graphQlQuery } from "./graphql";

const processor = new BatchProcessor(EventType.SQS);
const logger = new Logger({ serviceName: "responsePublisher" });

/**
 * Run a publish response for each message in the output SQS queue
 */
const recordHandler = async (record: SQSRecord): Promise<void> => {
    const payload = record.body;
    if (payload) {
        const item = JSON.parse(payload);

        const req = JSON.parse(item.Message);
        logger.debug("Processed message", req);

        const query = `
          mutation Mutation {
            publishResponse (data: ${JSON.stringify(
                item.Message
            )}, sessionId: "${req.data.sessionId}", userId: "${req.userId}") {
              data
              sessionId
              userId
            }
          }
      `;
        await graphQlQuery(query);
    }
};

export const handler = async (
    event: SQSEvent,
    context: Context
): Promise<SQSBatchResponse> => {
    logger.debug("Event", { event });
    // sort events by token sequence in case the response is streamed
    event.Records = event.Records.sort((a, b) => {
        try {
            const x: number = JSON.parse(JSON.parse(a.body).Message).data?.token
                ?.sequenceNumber;
            const y: number = JSON.parse(JSON.parse(b.body).Message).data?.token
                ?.sequenceNumber;
            return x - y;
        } catch {
            return 0;
        }
    });
    return processPartialResponse(event, recordHandler, processor, {
        context,
    });
};
