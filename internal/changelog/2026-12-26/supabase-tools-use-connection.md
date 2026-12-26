# Eva's Supabase tools use the team connection

- Eva's `supabase_*` tools now sign in with the team's Supabase connection, so an app no longer needs `SUPABASE_ACCESS_TOKEN`. A pasted token still works when the team has no connection.
- The project comes from `SUPABASE_PROJECT_ID`, then the project ref in the app's MCP Config, then the Supabase URL. The list wins because it can name several projects ("staging:…,prod:…"); MCP Config holds one.
- The tools also appear for a user whose only Supabase access is a team connection (`reposWithSupabase`).
- Connection tokens are not cached here: they expire, and `accessTokenOrNull` refreshes them.
