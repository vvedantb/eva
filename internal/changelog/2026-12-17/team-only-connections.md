# Connections belong to teams only

## Before

- Settings → Connections held each user's own sign-ins (web and phone). They won over the team's connection in every app the user worked in.
- Each status showed one of four sources (own, team, env key, none), with the account and team names.

## After

- The personal Connections page is removed from web and phone settings. All sign-ins live on a team's Connections tab, and a user's Personal team covers solo work.
- Agents use the repo team's connection, then a team or repo env key.
- Backend:
  - `ConnectionOwner` is gone; tokens, OAuth and the gateway take a `teamId`.
  - `startOAuth` and `disconnect` require `teamId`.
  - `listStatuses` and the `by_user_provider_team` index are removed.
  - Statuses are `oauth`, `env` or `none`. The team tab now also shows "Env key" when the team has one.
- Sign-ins return to `/teams/...` only.
- `statusDetail` and its test are removed (unused since the row subtext went).

## Decisions

- Agents in a shared team now act as the team's account. Members cannot add their own sign-ins. Accepted for simplicity.

## Follow-ups

- After the prod deploy, run `npx convex run migrations:movePersonalConnectionsToTeams` once. It moves the one personal Paper sign-in to its owner's Personal team.
- Then make `connectedAccountFields.teamId` required and delete the migration.
- Simple view still hides the team Connections tab, so Simple-view users have no Connections screen now.
