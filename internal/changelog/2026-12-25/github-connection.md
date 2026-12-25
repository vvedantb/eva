# GitHub connection

- New team connection: GitHub (`api.githubcopilot.com/mcp/`). Read-only until a team owner turns on "Allow writes", as for Sentry.
- It signs in with Eva's own GitHub App (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`), so it needs no new secrets. GitHub offers neither client metadata documents nor dynamic registration.
- Decision: the GitHub App, not a new OAuth App. An OAuth App needs the `repo` scope, which covers every private repository the person can reach. The App's token covers only repositories where the App is installed.
- Setup: add `https://<deployment>.convex.site/api/connectors/oauth/callback` to the GitHub App's callback URLs, once per deployment.
- Token exchange now asks for JSON, treats an `error` in an HTTP 200 reply as a refusal (so the row shows "Reconnect"), and keeps a token with no expiry and no refresh token until the provider rejects it.
- Disconnect deletes the token from Eva but does not revoke it at GitHub.
