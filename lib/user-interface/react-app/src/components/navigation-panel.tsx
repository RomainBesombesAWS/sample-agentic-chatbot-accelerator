/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------
File:
    ...
*/
import { SideNavigation, SideNavigationProps, Icon } from "@cloudscape-design/components";
import useOnFollow from "../common/hooks/use-on-follow";
import { useNavigationPanelState } from "../common/hooks/use-navigation-panel-state";
// import { AppContext } from "../common/app-context";
import { useState } from "react";
import { CHATBOT_NAME } from "../common/constants";

export default function NavigationPanel() {
    const onFollow = useOnFollow();
    //   const appContext = useContext(AppContext);
    const [navigationPanelState, setNavigationPanelState] = useNavigationPanelState();
    const [items] = useState<SideNavigationProps.Item[]>(() => {
        const items: SideNavigationProps.Item[] = [
            { type: "link", text: "Playground", href: "/", info: <Icon name="gen-ai" /> },
            { type: "link", text: "Sessions", href: "/sessions", info: <Icon name="list-view" /> },
            {
                type: "link",
                text: "Configurations",
                href: "/configurations",
                info: <Icon name="settings" />,
            },
            { type: "divider" },
            {
                type: "link",
                text: "Document Manager",
                href: "/documents",
                info: <Icon name="folder-open" />,
            },
            {
                type: "link",
                text: "Knowledge Base Manager",
                href: "/knowledgebase",
                info: <Icon name="file" />,
            },
            { type: "divider" },
            {
                type: "link",
                text: "Team",
                href: "https://aws.amazon.com/ai/generative-ai/innovation-center/",
                external: true,
            },
        ];

        return items;
    });

    // onChange - updates `navigationPanelState`
    const onChange = ({ detail }: { detail: SideNavigationProps.ChangeDetail }) => {
        const sectionIndex = items.indexOf(detail.item);
        setNavigationPanelState({
            collapsedSections: {
                ...navigationPanelState.collapsedSections,
                [sectionIndex]: !detail.expanded,
            },
        });
    };

    // Rendering
    return (
        <SideNavigation
            onFollow={onFollow}
            onChange={onChange}
            header={{ href: "/", text: CHATBOT_NAME }}
            items={items.map((value, idx) => {
                if (value.type === "section") {
                    const collapsed = navigationPanelState.collapsedSections?.[idx] === true;
                    value.defaultExpanded = !collapsed;
                }
                return value;
            })}
        />
    );
}
