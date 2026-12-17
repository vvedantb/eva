# Connectors are on when connected

## Before

- The team Connections tab had a "Used in apps" switch per connector. A connected connector stayed off until an owner flipped it. Sentry, PostHog, Vercel, Axiom and Supabase started off.

## After

- A connector reaches an app's agents whenever there is a sign-in or key for it: the caller's own, the team's, or an env key. Disconnect to turn it off.
- The team tab keeps only "Allow writes", for connectors that can opt in to writes. Owners only.
- An app's settings page shows the project field for each connector the caller has a sign-in or key for.
- Backend:
  - `CONNECTORS[*].defaultEnabled` and `isConnectorEnabled` are removed.
  - `setTeamConnector` is replaced by `setTeamConnectorWrites`.
  - `listTeamConnections` returns `writes` instead of `apps`.
  - `listRepoConnectors` drops `enabled`.

## Decisions

- Removing the switch means a connected sign-in cannot be kept away from agents. Accepted: that case is rare, and the switch confused people.

## Follow-ups

- After the prod deploy, run `npx convex run migrations:dropTeamConnectorEnabled` once.
- Then drop `enabled` from `teamConnectorSettingValidator` and delete the migration.
