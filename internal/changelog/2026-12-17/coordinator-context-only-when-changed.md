# Coordinator turns resend the summary and task table only when they change

## Before

- Every coordinator turn put the full `COORDINATOR_RULES`, the project summary and a task table (up to 60 rows, mostly finished tasks) into the user message. Each turn added a new copy to the history, about 5,300 tokens in project 9.

## After

- Cut 3 (safe part only): for Claude coordinators, `COORDINATOR_RULES` move into the launch-time system prompt (`sessionSystemPrompt` in `_sessions/coordinatorRules.ts`). Other providers still get the rules at the head of each turn. Situational rules into tool descriptions (3b) are not done: they need a paid eval.
- Cut 4: the summary and the task table each go in full only when their fingerprint differs from the one the last claimed turn carried. Otherwise the turn gets one line ("Summary and task table unchanged since your last turn"), with a pointer to `get_eva_doc` and `list_agents` if the copies are not visible.
- The task table drops finished tasks (launched or cancelled, with no open ask and no new report) and shows one count line instead. Open rows are capped at 60.
- The chat stores what the model holds in `sessionChats.coordinatorContext` (hashes and the time of the delivering reply), written when the daemon claims the staged turn (`pendingTurn.coordinatorContext`).
- The next turn sends both in full again when: a reply since that turn shows a "Context compacted" or "Earlier context lost" notice, 30 or more replies passed, the model is not Claude, a non-Claude turn ran in between, or the turn was restaged.

## Decisions

- Compaction is not signalled to the backend. The runner already writes a "Context compacted" notice step to the reply's activity log, so the backend reads that. No runner change was needed.
- Delivery is recorded at claim, not at build: a built prompt may be restaged or dropped before the model sees it.
- When the signal is missing the fallback is full text, never the short line.
