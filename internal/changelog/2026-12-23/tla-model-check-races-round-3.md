# Six more races found with TLA-ts model checking, round 3

- Cancelling a snapshot build, or replacing one that timed out, deletes its prep VM (`snapshotBuilds.prepSandbox`). Before, nothing recorded that VM, so it ran for up to 24 hours.
- A repo group snapshot built from an old primary snapshot is thrown away. Before, it could replace a newer one, and new sessions then ignored the group snapshot.
- GitHub, connector and Codex logins share one renewal helper (`_shared/tokenRefresh.ts`), so a single-use refresh token is spent once. Before, two requests at the same time could make one fail. A GitHub login that can no longer renew now asks the person to connect again.
- When two pushes sync `.eva/config.json` or skills at the same time, the newer one wins.
- A preview comment shows "in preview" only after a preview sync that includes its merge.
- Captures from one task turn no longer release or label the next turn's coordinator update.
