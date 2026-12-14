# Per-repo connections, Sentry and PostHog, team sharing

Goal: a connection stays the user's (one sign-in per tool), but each repo chooses which connections its sandboxes get, with an optional scope and a read-only default. Add Sentry and PostHog. Make "Share with team" work.

## Current behaviour (anchors)

- `resolveConnectorLaunchEnv` (`_connectors/resolve.ts`) injects every connector the launching user has, into every sandbox, in every repo.
- `connectedAccounts.shared` is written by `setShared` and never read. Teammates never get a shared connection.
- The sandbox gets one env pair per connector (`LINEAR_MCP_*`, `FIGMA_MCP_*`, `PAPER_MCP_*`); `callback-src/evaMcp.ts` knows each one by name.
- Paper write access is the `PAPER_MCP_ALLOW_WRITES` repo or team env var.
- `.eva/mcp.json` names `eva`, `linear`, `figma`, `paper` are always reserved, even when the connector is off.

## Research (09 Dec 2026)

- Sentry: `https://mcp.sentry.dev/mcp[/<org>[/<project>]]`. Auth server `mcp.sentry.dev` accepts Eva's client metadata document (authorize page shows "Eva | Authorize Sentry MCP"; a fake client id gets 400). Tools carry `readOnlyHint`, so the read-only proxy works. Protected-resource metadata is per path, so Eva sends no `resource` param (token not bound to one path).
- PostHog: `https://mcp.posthog.com/mcp`, US and EU on one URL. `readonly=true` query hides write tools server-side; `project_id` pins the start project (not an access limit; access limits are chosen on PostHog's consent screen). Auth server `oauth.posthog.com`, client metadata documents supported. Granular scopes.

## Design

1. **Connector table** (`_connectors/providers.ts`) gains:
   - `defaultEnabled`: Linear, Figma, Paper `true` (no change for existing repos); Sentry, PostHog `false` (prod data, opt-in per repo).
   - `writes`: `"allowed"` (Linear, Figma), `"optIn"` (Paper, Sentry: read-only proxy unless the repo allows writes), `"never"` (PostHog: read scopes only, `readonly=true`).
   - `scope`: Sentry `org` or `org/project` appended to the URL path; PostHog numeric `project_id` query param; none for the rest.
2. **Repo setting** `githubRepos.connectors?: { provider, enabled, allowWrites?, scope? }[]`, per app (not copied to sibling apps: each app has its own Sentry project). Effective `enabled = row?.enabled ?? spec.defaultEnabled`.
3. **Sandbox contract**: one env var `EVA_CONNECTOR_MCP` holding `[{ name, url, auth, readOnly }]`. The callback builds an http server, or the stdio read-only proxy when `readOnly`. Adding a connector no longer touches `callback-src`. `PAPER_MCP_ALLOW_WRITES` is removed (replaced by the repo switch).
4. **Reserved names**: a repo `.eva/mcp.json` entry is dropped only when a connector with that name is actually injected (plus `eva`). carepulse-ts keeps its manual `sentry` until the repo turns the Sentry connection on.
5. **Sharing**: token order is own sign-in → a teammate's shared sign-in → team or repo env key. Settings → Connections shows "Using <teammate>'s shared connection".
6. **UI** (web + phone): repo MCP Config page gets a "Connections" section: one row per connector with an on/off switch, the scope field when the connector has one, and "Allow writes" for `optIn` connectors. Settings → Connections lists Sentry and PostHog.

## PostHog scopes

`openid profile email` plus read scopes for analytics and debugging: `query insight dashboard event_definition property_definition feature_flag experiment cohort project organization error_tracking logs survey annotation action user` (`:read`). Left out on purpose: `person:read`, `session_recording:read` (personal data; UK GDPR data minimisation).

## Verification

- convex-test: launch env for (a) repo default, (b) Sentry on with scope and read-only, (c) teammate shared token, (d) PostHog URL params.
- callback tests: `EVA_CONNECTOR_MCP` parsing, proxy vs http, reserved-name merge.
- Proxy against a fake MCP server (as for Paper).
- Live authorize-page probe for Sentry and PostHog with Eva's prod client id.
- Browser check of the new repo section on the local app.

## Open questions

- Several accounts for one tool (pick per repo): not in this version.
- Vercel, Axiom, Supabase: later.
