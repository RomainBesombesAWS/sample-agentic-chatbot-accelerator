// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------
import { extensions, util } from "@aws-appsync/utils";

export function request(_) {
    return {
        payload: null,
    };
}

export function response(ctx) {
    const filter = {
        agentRuntimeId: { eq: ctx.args.agentRuntimeId },
    };
    extensions.setSubscriptionFilter(util.transform.toSubscriptionFilter(filter));
    return null;
}
