# Connector switches move to the team

## Before

- Each app's MCP Config page turned each connector on or off, set "Allow writes", and set the connector's project (Sentry project, Vercel project and so on).
- Apps in one team could differ, and any member with repo access could change them.

## After

- The team's Connections tab has a "Used in apps" section. Team owners turn each connector on or off and allow writes for all the team's apps. Members see the switches but cannot change them.
- An app's MCP Config page shows only the project field for each team-enabled connector that has one, with a link to the team's Connections tab. With no such connector, the section is hidden.
- Backend:
  - `teams.connectors` holds the team's choices.
  - `appConnectorSettings` merges the team's choices with the app's scopes, and `repoConnectorSettings` loads both. The launch env, the gateway and `listRepoConnectors` all use them.
  - `setRepoConnector` is replaced by `setRepoConnectorScope` (any member with repo access) and `setTeamConnector` (team owners only).
  - `listTeamConnections` returns `apps`.

## Decisions

- Scope stays per app, because each app maps to its own Sentry, Vercel, PostHog or Supabase project.
- Only owners change the switches, to match who manages team connections.
- Rejected: team defaults with per-app overrides. Apps that differ are the confusion this change removes.

## Follow-ups

- After the prod deploy, run `npx convex run migrations:moveConnectorSettingsToTeams` once. Until then, `carepulse-ts apps/eprocurement` falls back to connector defaults (Paper and Linear on; Sentry, PostHog, Vercel, Axiom and Supabase off).
- Then drop `enabled` and `allowWrites` from `repoConnectorSettingValidator` and delete the migration.
