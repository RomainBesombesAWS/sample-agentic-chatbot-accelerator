// ----------------------------------------------------------------------
// Copyright 2026 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { util } from "@aws-appsync/utils";
export function request(ctx) {
    const userId = ctx.identity.sub;
    return {
        operation: "DeleteItem",
        key: util.dynamodb.toMapValues({ UserId: userId }),
    };
}

export function response(ctx) {
    if (ctx.error) {
        util.error(ctx.error.message, ctx.error.type);
    }

    return ctx.result;
}
