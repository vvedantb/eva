# Paper connection is read-only by default

- Sandboxes now reach Paper through a small stdio proxy (`callback-src/paperMcpProxyMain.ts`) instead of connecting to `https://mcp.paper.design` directly. The proxy lists only tools Paper marks `readOnlyHint` and refuses calls to any other tool with a tool error the agent can read.
- Set `PAPER_MCP_ALLOW_WRITES=1` in repo or team env vars to skip the proxy and give agents all of Paper's tools.
- The proxy is bundled into the callback script at build time (`EVA_PAPER_MCP_PROXY_SOURCE`) and written to the sandbox's temp dir at startup, so it works for Claude, Codex, Cursor and OpenCode alike.
