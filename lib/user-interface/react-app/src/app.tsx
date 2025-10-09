/* Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

This is AWS Content subject to the terms of the Customer Agreement
----------------------------------------------------------------------

*/
import { BrowserRouter, Route, Routes } from "react-router-dom";
import GlobalHeader from "./components/global-header";
import Playground from "./pages/chatbot/playground";
import NotFound from "./pages/not-found";
import "./styles/app.scss";

import AgentCoreManagerPage from "./pages/admin/agent-core-manager";
import DocumentManagerPage from "./pages/admin/documents";
import KnowledgeBaseManagerPage from "./pages/admin/kb-manager";
import AgentManagerPage from "./pages/admin/strands-agent-manager";
import ConfigurationPage from "./pages/chatbot/configurations";
import SessionPage from "./pages/chatbot/sessions";

function App() {
    // const appContext = useContext(AppContext);
    const Router = BrowserRouter;

    return (
        <div style={{ height: "100%" }}>
            <Router>
                <GlobalHeader />
                <div style={{ height: "56px", backgroundColor: "#000716" }}>&nbsp;</div>
                <div>
                    <Routes>
                        <Route index path="/" element={<Playground />} />
                        <Route path="/:sessionId" element={<Playground />} />
                        <Route path="/sessions" element={<SessionPage />} />
                        <Route path="/configurations" element={<ConfigurationPage />} />
                        <Route path="/documents" element={<DocumentManagerPage />} />
                        <Route path="/knowledgebase" element={<KnowledgeBaseManagerPage />} />
                        <Route path="/agents" element={<AgentManagerPage />} />
                        <Route path="/agent-core" element={<AgentCoreManagerPage />} />
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                </div>
            </Router>
        </div>
    );
}

export default App;
