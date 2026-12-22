# Linear signs in like Paper; Figma shows Unavailable

- Linear now uses Eva's client metadata document against `mcp.linear.app`, so it needs no `LINEAR_CLIENT_ID` or `LINEAR_CLIENT_SECRET`. The old `linear.app/oauth` app setup, its `actor` parameter and the GraphQL profile lookup are removed.
- Linear import (`linearActions.fetchIssues`) calls Linear's MCP `get_issue` tool. It works with a Linear sign-in or a `LINEAR_API_KEY`.
- Figma has no sign-in: its MCP server accepts only clients in Figma's catalog. Its row shows "Unavailable" with no Connect button, and it is off by default for apps. `FIGMA_API_KEY` still reaches sandboxes as a normal env var.
- A connector whose MCP rejects env keys no longer shows "Env key" in Connections.
- `ConnectorSpec` groups all sign-in fields under `oauth` (null when Eva cannot sign in).
- Removed the pre-deploy env-only fallback for Settings → Connections (`useEnvConnectorStatuses`).
