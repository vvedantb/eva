## Rail: live badge on the Projects tile - 2026-12-07

- The Projects tile in the far-left rail shows a green count of projects whose coordinator sandbox is awake, like Sessions and Quick tasks.
- New query `projects.countSandboxProjects({ repoId })` counts unarchived projects whose session is `active` or `starting`. It reads only live project sessions (`liveOwnedSessionStatuses`), the same awake rule as `agentTasks.countSandboxTasks`.
- `RepoRail` sums it per repo with the shared `useAwakeSandboxTotalAcrossRepos` hook (also used by the Quick tasks badge). The count loads in `RepoRailLiveData` beside the session count, so simple view and the ErrorBoundary hide it the same way. Both count queries are module constants: `api.x.y` returns a new proxy on each access, which made `useQueries` resubscribe every render ("Too many re-renders").
- Screen readers hear "Projects, N active"; the tooltip shows "Projects (N)".
- The phone tab bar shows no live counts, so the phone has no change.
