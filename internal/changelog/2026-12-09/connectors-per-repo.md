# Per-app connections, Sentry and PostHog, team sharing

- Each app's Settings → MCP Config has a Connections section (web and phone): a switch per connector, its scope (Sentry `org` or `org/project`, PostHog project ID), and "Allow writes" where the connector supports it. Linear, Figma and Paper stay on by default; Sentry and PostHog are off until an app turns them on.
- New connectors: Sentry (`mcp.sentry.dev`, read-only through Eva's proxy unless the app allows writes) and PostHog (`mcp.posthog.com`, always read-only: `readonly=true` plus read scopes only, no person or session-recording scopes). Both sign in with Eva's client metadata document.
- "Share with team" now works: a sandbox uses your own sign-in, then a teammate's shared sign-in, then a team or repo env key. Settings → Connections shows "Using <teammate>'s shared connection".
- Sandboxes get one `EVA_CONNECTOR_MCP` list instead of an env pair per connector, so new connectors need no `callback-src` change. The Paper-only proxy is now `readOnlyMcpProxy` for any connector. `PAPER_MCP_ALLOW_WRITES` is gone; use the app's "Allow writes" switch.
- A repo `.eva/mcp.json` entry is now dropped only when Eva injects a connector with the same name (plus `eva`), so manual entries such as `sentry` keep working until the app turns that connector on.
