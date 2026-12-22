# "Needs you" waits until the task's agent stops

- A project task with an open PR shows "Needs you" (review) only when its agent no longer runs.
- While the agent still works (waiting for CI, fixing checks, merging), the task shows "Working".
- The rule reads the existing `runPending` fact (a turn open or a run queued), so task lists, board cards, sidebar pills, the phone, the Inbox and the coordinator's task table all follow.
