# A turn waits for its new branch, and a crashed workflow closes its turn

## Before
- After a PR merged, the agent could start its next turn before Eva had checked out the new branch. The checkout then failed on the agent's edits and the workflow died.
- Nothing closed a turn whose workflow had died, so it stayed "working" and held the queue (22 December 2026, 14 minutes).
- The end of one turn looked for a PR on the next turn's branch, waited over two minutes and posted "Failed to create task PR".
- Reopened `eva/task-…` branches gained another `-2` each time.

## After
- The agent gets the prompt only after the new branch is checked out, and the prompt names that branch.
- A crashed turn workflow closes its turn with the error, and the queue moves on.
- PR creation stops quietly when the session has moved to a new branch, because the old one has merged.
- Reopened branches count up: `-2`, `-3`, `-4`.

## Decisions
- The staged prompt carries `awaitingBranch`. The daemon stays warm but cannot claim the turn until the workflow clears it.
- Only a turn that follows a merge waits. Other turns start as fast as before.
