# Eight more races found with TLA-ts model checking, round 4

- An automation run that is cancelled while Eva creates its GitHub check no longer leaves a second check "in progress" on the commit. One sync at a time holds the check (`automationRuns.checkRunSyncingAt`).
- When two automation runs comment on one PR, the older run's comment is always the one marked outdated.
- A notification is emailed once. Before, two emails at the same time, or an email and the daily digest, could repeat it. An email that fails puts its notifications back.
- The newer favicon wins when two logo syncs overlap.
- A title typed while Eva generates a new one is kept, for sessions and projects.
- A PR renamed twice in a row ends on the last title.
- Restoring the workspace to before a turn holds new turns until the files are back (`sessions.restoringUntil`). Before, a message sent during the restore let the agent work on files that were then reset.
- Asking Eva to watch a PR again during a check resets the comment budget. Before, the check wrote the old count back.
