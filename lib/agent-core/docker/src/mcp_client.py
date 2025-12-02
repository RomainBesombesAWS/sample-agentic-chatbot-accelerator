# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# ------------------------------------------------------------------------ #
import os
from logging import Logger

from boto3 import Session
from strands.tools.mcp.mcp_client import MCPClient

from .mcp_auth import streamablehttp_client_with_sigv4

# get credentials from agent-core-iam-exec-role
SESSION = Session()
CREDENTIALS = SESSION.get_credentials()


class MCPClientManager:
    def __init__(self, mcp_servers: list[str], logger: Logger):
        self.mcp_clients: dict[str, MCPClient] = {}
        self.mcp_servers = mcp_servers
        self.logger = logger

    def _create_mcp_client(self, mcp_server_name: str) -> MCPClient:
        """Create MCP client for a specific server."""
        from .registry import AVAILABLE_MCPS

        # if client exists don't recreate it
        if mcp_server_name in self.mcp_clients:
            return self.mcp_clients[mcp_server_name]

        if mcp_server_name not in AVAILABLE_MCPS:
            raise ValueError(
                f"Invalid MCP Server name: {mcp_server_name}. \
                              Available MCP servers are: {AVAILABLE_MCPS.keys()}"
            )

        try:
            self.logger.info(AVAILABLE_MCPS)
            mcp_url = AVAILABLE_MCPS[mcp_server_name]["McpUrl"]
            self.logger.info(
                f"initializing {mcp_server_name} MCP server with URL: {mcp_url}"
            )

            mcp_client = MCPClient(
                lambda: streamablehttp_client_with_sigv4(
                    url=mcp_url,
                    credentials=CREDENTIALS,
                    service="bedrock-agentcore",
                    region=os.environ.get("AWS_REGION"),
                )
            )

            self.logger.info(
                f"Initialized the MCP Server named [{mcp_server_name}]",
                extra={"mcpUrl": mcp_url},
            )
            return mcp_client
        except Exception as e:
            self.logger.error(
                f"Failed to initialize MCP Server named [{mcp_server_name}]: {e}"
            )
            raise

    def init_mcp_clients(self):
        """Create an MCP client for each MCP server"""
        for mcp_server_name in self.mcp_servers:
            # if client exists and there is an active session, don't recreate it
            if mcp_server_name in self.mcp_clients:
                if self.mcp_clients[mcp_server_name]._is_session_active():
                    self.logger.info(
                        f"MCP client for {mcp_server_name} already exists, will not recreate it."
                    )
                    continue

            mcp_client = self._create_mcp_client(mcp_server_name)
            self.logger.info(f"Created MCP client for {mcp_server_name}")
            try:
                mcp_client.start()  # Open connection
                self.logger.info(f"Opened connection to MCP server {mcp_server_name}")
                self.mcp_clients[mcp_server_name] = mcp_client
            except Exception as e:
                self.logger.error(
                    f"Failed to open connection to MCP server {mcp_server_name}: {e}"
                )
                raise

    def cleanup_connections(self):
        """Close all MCP client connections and clear the client list."""
        if self.mcp_clients:
            for client in self.mcp_clients.values():
                client.stop(None, None, None)
            self.mcp_clients = {}

    def load_mcp_tools(self) -> list:
        """Aggregate tools from all MCP clients."""

        mcp_tools = []

        if not self.mcp_clients:
            self.init_mcp_clients()  # init mcp clients if not already done!

        for client in self.mcp_clients.values():
            mcp_tools.extend(client.list_tools_sync())

        return mcp_tools
