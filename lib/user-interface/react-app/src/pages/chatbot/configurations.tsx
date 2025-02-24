// ----------------------------------------------------------------------
// Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
//
// This is AWS Content subject to the terms of the Customer Agreement
// ----------------------------------------------------------------------

import { useState } from "react";
import BaseAppLayout from "../../components/base-app-layout";
import { BreadcrumbGroup } from "@cloudscape-design/components";
import Configurations from "../../components/chatbot/configurations";
import { CHATBOT_NAME } from "../../common/constants";

import useOnFollow from "../../common/hooks/use-on-follow";

export default function ConfigurationPage() {
    const [toolsOpen, setToolsOpen] = useState(false);
    const onFollow = useOnFollow();

    return (
        <BaseAppLayout
            contentType="table"
            toolsOpen={toolsOpen}
            onToolsChange={(e) => setToolsOpen(e.detail.open)}
            breadcrumbs={
                <BreadcrumbGroup
                    onFollow={onFollow}
                    items={[
                        {
                            text: CHATBOT_NAME,
                            href: "/",
                        },
                        {
                            text: "Configurations",
                            href: "/chatbot/configurations",
                        },
                    ]}
                />
            }
            content={<Configurations toolsOpen={true} />}
        />
    );
}
