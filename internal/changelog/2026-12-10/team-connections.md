# Team connections replace "Share with team"

- Each team page has a Connections tab (web and phone). Only team owners connect or disconnect; members see what is connected.
- A sandbox now uses your own sign-in, then the app's team connection, then a team or repo env key. A sign-in never reaches apps of another team, and a teammate's own sign-in is never used for you.
- "Share with team" is gone from Settings → Connections; those sign-ins are yours only. `connectedAccounts.setShared` and the shared-sign-in lookup are removed.
- `connectedAccounts` rows get an optional `teamId`; indexes `by_user_provider_team` and `by_team_and_provider` replace `by_user_and_provider`. Deleting a team deletes its connections.
- The `shared` field stays in the schema, unused, until a migration clears it in prod (one prod row still has `shared: false`).
