# Convex connection

- New team connection: Convex, on the team's Connections tab (web and phone). It replaces `CONVEX_DEPLOY_KEY`, `PROD_CONVEX_DEPLOY_KEY` and their URLs for Eva's data tools (`run_query`, `query_table`, `list_tables`, `get_document`, `count_table`).
- A team owner then picks a Production and a Development deployment per app, in MCP Config. The picks are stored in `githubRepos.convexDeployments`.
- An app with no pick, or a team with no connection, still uses the pasted keys.
- Setup: register an OAuth app in Convex (Team Settings → Applications) with redirect URI `https://<deployment>.convex.site/api/connectors/oauth/callback`. Then set `CONVEX_OAUTH_CLIENT_ID` and `CONVEX_OAUTH_CLIENT_SECRET` on Eva's deployment. Until then the row shows "Unavailable".

## Decisions

- Only team owners pick deployments. The sign-in reaches every project of the Convex team, so a pick decides what data the app's members can read.
- `pick` saves the URL that Convex reports, not one from the client.
- Each pick stores its Convex team. When the app moves team, or the team connects another Convex team, the pick is ignored and the pasted keys apply. Reconnecting the same Convex team brings it back.
- Convex OAuth tokens can also write. Agents never get the token or an MCP server for it (`mcpUrl: null`); only Eva's read-only tools use it.
- The tools use a deploy key from Convex's `create_deploy_key`, which wraps the same OAuth token, so every endpoint gets the credential form it already accepts.
- Disconnect also deletes the token at Convex.
- `CONVEX_SOURCE_DEPLOY_KEY` (seeding) and keys used by an app's own build stay as secrets.
