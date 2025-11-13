// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
export function request(ctx) {
    return {
        payload: {
            agentName: ctx.arguments.agentName,
        },
    };
}

export function response(ctx) {
    return ctx.result;
}
