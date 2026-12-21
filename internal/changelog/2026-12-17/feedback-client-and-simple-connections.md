# Outside feedback records the MCP client; Simple view shows team Connections

## Before

- Feedback sent through the Eva MCP from outside Eva did not say which client sent it. `clientInfo` arrives only on `initialize`, and the handler keeps no state between requests.
- Simple view hid the team Connections tab on web (`SIMPLE_VIEW_HIDDEN_TEAM_TABS`, `TeamDetailClient`) and on mobile.

## After

- `mcp/native.ts` reads the `User-Agent` on every request. `mcpClientName` (`mcp/toolShared.ts`) keeps only the leading product name, lowercased ("claude-code/2.1.0 (cli)" → "claude-code").
- It flows through `handleMcpRequest` → `McpCredentials.client` → `submit_feedback` → `createExternalFromAgent`, and is stored as the optional `client` field on outside rows.
- `feedback.list` returns `client` on the external source. `feedbackSourceLabel` shows "owner/repo · Outside Eva · claude-code".
- The team Connections tab shows in Simple view on web and mobile. On mobile, a tab that Simple view hides falls back to Members.

## Decisions

- User-Agent, not a session store keyed on `initialize`: it needs no state and no new table, and works per request. The cost: a client with a generic User-Agent (for example "node") is stored under that name.
- Only the product name is stored, not the version or platform. That is all the Feedback page needs (data minimisation).
