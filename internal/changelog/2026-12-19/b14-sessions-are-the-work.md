# Sessions are the work (B14, PR 1 of 2)

## Before
- Each piece of work was two rows: an `agentTasks` record (title, prompt, status, priority, labels, schedule, project) and a `sessions` runtime row, linked by `sessions.owner`. A project task got its session only when it first ran.
- Task ids were the foreign key in PR owners, subscribers, runs, run summaries, reports, batches, wakes, coordinator links, chat sources, chat reads, proposals, preview tool calls, notifications, routed threads, automation findings and evaluation issues.
- Project task links used the task number: `/projects/P/<task number>`.
- MCP tools used task terms (`create_task`, `start_task`, `update_task`, `merge_task_into` and others).

## After
- One `sessions` row per piece of work (standalone session, project task, Draft). It holds the record: `workStatus` (the same seven statuses), `projectId`, description, attachments, labels, priority, origin, schedule (`run`), close times, coordinator fields, `mergedIntoSessionId`, and `legacyTaskNumber` (the old task number). A coordinator chat has `coordinatorOf`. `owner` is optional and kept only by project preview and Manager Ave sessions.
- New work gets its session at once (`insertWorkSession`): status closed, no sandbox, branch `eva/session-<id>`. `ensureWorkSession`, `findWorkSession` and on-demand creation are gone.
- Writers write only the session row. PRs are always session-owned (`taskPrOwner` is gone). `settleSessionPrs` settles project sessions on merge; a standalone session is still not auto-settled (#1967).
- One number for all work: the session number. `/projects/P/<n>` opens session n; an old task number redirects through `sessions.legacyTaskPage` (kept forever). `/quick-tasks/<n>` redirects the same way.
- `api.agentTasks.*` moved to `api.sessions.*` (renamed where names clashed: `getWork`, `updateWork`, `deleteWork`, `restoreWork`, `listWork`, `listDeletedWork`, `listBoardPage`, `countBoard`, `listBoardNav`, `createBatch`, `listFailedRunIds`). Web, phone and `@eva/shared` read session rows (`workStatus`, session ids). The shared route rule is `@eva/shared/workRoute`.
- MCP tools renamed, no aliases: `create_session` → `launch_session`; `create_task` → `create_session`; `create_and_run_task` → `create_and_start_session`; `create_tasks_batch` → `create_sessions_batch`; `create_tasks_from_automation_findings` → `create_sessions_from_automation_findings`; `start_task` → `start_session`; `update_task` → `update_session`; `merge_task_into` → `merge_session_into`; `retry_task` → `retry_session`; `archive_task` → `delete_session`; `unarchive_task` → `restore_session`; `schedule_task`, `cancel_scheduled_task`, `update_scheduled_task` → `schedule_session`, `cancel_scheduled_session`, `update_scheduled_session`. Args use session ids or numbers.
- `linkedRepoIds` is not carried: `sessionRepos` holds a session's repos from creation. The migration inserts them for a task that had none.
- Visible: `#<task number>` shows as `#<session number>`; links to findings, duplicates and arena issues open `/sessions/N`; open project tabs reset once; context usage counts runs by chat, so runs logged under an old task id no longer show.
- Old shape until the migration runs: one reader, `_sessions/record.ts` (`withWorkRecord`, `loadWorkSessionForWrite`, which moves an unmigrated row before a write), plus old-id lookups marked "old shape until tasksIntoSessions runs". Lists read the new indexes, so an unmigrated row is missing from lists until the migration runs.
- Removed migrations that wrote tasks: `settleMergedTasks`, `unhideSessionRecords`, `closeSpentBranchPrs`, `backfillTaskRuns`, `draftQuickTasksToSessions`, `indexNestedChatReads`, `backfillTaskSubscribers`, `legacyProjectThreads`.

## Deploy order
1. Deploy backend, web and phone together, at a quiet time (old phone builds break; agents mid-run lose the old tool names until their next turn; the new `sessions` indexes backfill).
2. `npx convex run dataMigrations:tasksIntoSessions --prod` and wait until it finishes. It moves every task into its session (inserting one with no sandbox where none exists; a deleted task's session is deleted), gives coordinator chats `coordinatorOf`, then re-points every task id to the session id. Safe to re-run: a moved task has `movedToSessionId`.
3. Check in the dashboard: no `agentTasks` row without `movedToSessionId` (a task with no repo and no session cannot move; delete it) and no `pullRequests` row with `owner.kind = "task"`.
4. Merge and deploy PR 2.

## Follow-ups (PR 2, after the migration ran)
- Drop `agentTasks`, `sessions.owner`'s old kinds and `by_owner_*`; give project preview and Manager Ave sessions their own markers so `owner` can go.
- Drop the reader fallback, the migration, `movedToSessionId` and the old task-id fields (`taskId`, `taskIds`, `threadTaskIds`, `createdTaskId`, `duplicateOfTaskId`, `sourceTaskId`).
- `sessionChats.claudePersistenceSeed` keeps old task ids on purpose (Claude resume key): change its validator to a string instead of dropping the values.
- Rename leftover `_agentTasks/` modules that now hold session code.
