# Plan usage meter moves to the app rail and covers every Claude credential

- The meter is a rail tile above Search. It shows the tightest window across every Claude credential the viewer can run on. The popover lists each credential and refreshes all readings on open.
- The meter no longer sits in the session, project or quick task chat headers.
- `usageLimits.getForViewer` and `usageLimitsActions.refreshAll` take no repo. The credential list is personal and shared accounts, plus one entry for each team that holds a shared Claude token (team env vars, or a team repo's env vars).
- The refresh action writes through `usageLimits.storeRefreshedReadingInternal`, not the sandbox's `report` mutation, so it needs no repo access check.
- Phone: the usage sheet and the usage-limit recovery card call the same repo-free functions. Old APKs that pass `repoId` fail validation until the next release.
