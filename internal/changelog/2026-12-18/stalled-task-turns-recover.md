# Stalled task turns recover, and the coordinator can retry them

- Root cause (task #126, 18 Dec 2026): the sandbox ran out of memory. Free RAM fell from 15.3 GB to 71 MB and 6 GB of swap filled. The kernel never OOM-killed anything (`oomKills=0`), so the VM froze and the turn stalled.
- The callback daemon now runs a memory guard (`startMemoryGuard` in `callback-src/runtime/vmMemory.ts`). With under 256 MB free and swap 90% full, it kills the biggest expendable process by `oom_score` (dev services first) before the VM freezes. Kills show on the `[heartbeat][vm]` log line.
- A stalled turn retries once even after partial output: it resumes the conversation with `STALL_CONTINUE_PROMPT`. An empty stall still replays the prompt. The one-retry-per-user-message guard stays.
- A coordinator's message to its task is now a task run. A stall or error counts as a failed run, the task table shows it failed, and `retry_task` works.
- The turn-end wake says "stalled" and gives the error. `closeTurn` now passes the closed turn, with its error, to its hooks.
