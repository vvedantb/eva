# Project chat: a task's captures show with its report, before Eva reacts

- `forwardTaskMediaToCoordinator` attaches a turn's screenshots and recordings to the task's report or ask row from that turn in the coordinator chat; only a turn with no report gets its own "Shared N captures" row.
- A turn-end wake carries `captureHold` (60 s bound, `CAPTURE_HOLD_MS`); `deliverPendingCoordinatorWakes` holds the whole delivery until the sandbox reports its harvest, then the harvest schedules it.
- The sandbox harvest now always calls `screenshots:attachMedia`, with an empty list when it captured nothing, so the hold ends at once.
