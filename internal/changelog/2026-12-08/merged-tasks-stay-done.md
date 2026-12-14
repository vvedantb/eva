# Merged tasks stay done

- A task whose PR merged while a turn was open now moves to Done when that turn closes, whatever kind of turn it is. Before, only the end of a normal turn's workflow settled the task. A synthetic continuation, a Stop or a stall skipped that step, so the task stayed In review (project task #653, vvedantb/eva#1823: merged at 00:29:43 UTC, 8 Dec 2026, during a synthetic turn that closed at 00:29:52).
- `closeTurn` calls `settleTaskOnTurnClose`, which runs `settleTaskPrs` only while the task's branch is the merged one. A task reopened on a new branch for a follow-up still settles at the end of its turn's workflow, after its new PR opens.
- `branchMerged` moved from `_agentTasks/reopen.ts` to `_agentTasks/settle.ts`.

Migration, once after the backend deploy: `npx convex run dataMigrations:settleMergedTasks --prod`
