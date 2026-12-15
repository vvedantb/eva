## Rail: Sessions live badge follows "Show all sessions" - 2026-12-14

- The green Sessions badge in the far-left rail now counts only the active sessions the Sessions list shows. With "Show all sessions" off, it counts only sessions you started. With it on, it counts all active sessions, as before.
- `githubRepos.countActiveSessions` is replaced by `githubRepos.listActiveSessionStarters`. It returns `{ userId, createdBy }` for each active, unarchived, standalone session, with the same reads as before.
- `RepoRail` applies the shared `filterSessionsStartedBy`, the same rule as the list, with the `showAll` setting from `useSessionsSidebarSettings`. Same pattern as the Projects badge (`listAwakeProjectOwners`).
- The phone has no Sessions badge, so the phone has no change.
