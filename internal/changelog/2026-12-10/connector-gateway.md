# Connectors go through Eva, so short sign-ins no longer expire mid-chat

- Sandboxes now reach every connector (Paper, Linear, Figma, Sentry, PostHog, Vercel, Axiom, Supabase) at Eva's `/api/connector-mcp/<provider>`, with the sandbox's eva MCP token. Eva adds the live provider token to each request, and refreshes it when it is near expiry.
- Before, the provider token was put into the chat's daemon once, at spawn. Paper tokens last 5 minutes and the daemon lives for many turns, so Paper stopped working about 5 minutes after a daemon started. Reconnecting Paper or pressing Stop did not reach the running daemon.
- When a provider rejects a token before its stored expiry, Eva refreshes it once and retries. When the sign-in is gone, the agent gets a 502 that tells the user to reconnect in Eva; no restart is needed after that.
- Provider tokens no longer enter the sandbox (except `LINEAR_API_KEY` and `FIGMA_API_KEY` for CLI use).
- A failed refresh is now logged (`[connectors] <provider> token refresh failed`) instead of silently dropping the connector.
- Chats whose daemon started before this deploy keep the old behaviour until the daemon respawns.
