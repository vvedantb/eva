# Coordinator rules: scheduling and routine detail moves into the tools

## Before
- `COORDINATOR_RULES` (7,695 characters, sent on every coordinator turn) carried five bullets on `startAt`, scheduled-task briefs, moving and cancelling scheduled tasks, creating routines, and the routine tool names.

## After
- One bullet stays: "To start a task later, pass startAt. For work that repeats, create a routine, not a task." The rules are 6,705 characters.
- The detail moved to the tools it explains: the `startAt` argument (relative time to ISO with the person's offset, stand-alone brief), `create_routine` (when to use it, gate, plain-words reply) and `cancel_scheduled_task` (run it now with `start_task`).
- The routine-wake rule stays in the prompt, because no tool covers it.
