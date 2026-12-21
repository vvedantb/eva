# Sessions: a merge no longer marks the session Done; Mark as Done is back

Decision of 15 December 2026: back to the B9 rule for every standalone session (B11 had put sessions on settle rule A).

## Before
- When all PRs of a standalone session were merged or closed, its task went Done (Cancelled if none merged) and the session retired (sandbox stop, 48h delete).

## After
- A standalone session's settled PRs change nothing on their own. The owner gets the settled inbox item, which again ends with "Mark the session done when you have finished with it."
- The chat composer shows the "Mark as Done" chip (tooltip / accessibility label "PR merged" or "PR closed") on web (`SettledPrChip`, in `ChatPanel`'s status chips) and phone (`SettledPrChip`, composer status row of the Sandbox tab). It runs `sessions.markDone`: Done, or Cancelled when no PR merged, and the session retires. The toast offers Undo.
- `settleTaskPrs` skips a task whose session is standalone, so no caller (webhook, turn close, end-of-turn workflow, migrations) settles a session. `settleTaskOnTurnClose` and the end-of-turn workflow only run for task-owned sessions.
- Project tasks settle exactly as before, with the "PR merged → Done" chat event. Sessions log no new event.
- Unchanged: a message reopens a Done session; a session whose PR merged moves to a fresh branch on its next turn and opens a new PR.
- `settleSessionPrs` is gone; callers use `notifyIfSessionPrsSettled`. `settledPrLabel` is back in `@eva/shared`.

No migration: sessions that already went Done stay Done.
