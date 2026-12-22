# Drop agentTasks (B14, PR 2 of 2)

## Before
- After PR 1 and `tasksIntoSessions`, the `agentTasks` table still held 2,184 moved rows, and readers kept a fallback to it (`withWorkRecord`, `loadWorkSessionForWrite`, `sessionIdOfTask` and every "old shape until tasksIntoSessions runs" lookup).
- `sessions.owner` still marked project previews and Manager Ave sessions, and its old work kinds stayed in the schema.
- Old task-id fields sat next to the new session-id fields.

## After
- The `agentTasks` table, `movedToSessionId`, the `tasksIntoSessions` migration and its test are gone. A work session's record is only its session row: `asWorkSession(session)` (no database read) and `loadWorkSession(db, id)`.
- Preview and Manager Ave sessions have explicit markers: `sessions.previewOf` (project) and `sessions.aveThreadOf` (Ave thread), with a `by_preview_of` index. Nothing reads `owner` any more.
- `eva/task-<id>` branches (135 open sessions still run on them) resolve to their session through a new `sessions.by_branch` index, not through the task row.
- Dropped from the schema (prod held none on 19 December 2026): owner kinds `standalone`, `task`, `project`; `pullRequests` task owner and project `taskId`; `taskId` on `taskRuns`, `agentTaskRunSummaries`, `projectTaskReports`, `projectCoordinatorWakes`; `projectTaskBatches.taskIds`; the task member of `chatReads`, `sessionProposals`, `previewToolCalls` and `artifacts.chatParentId` parent ids; evaluation issue `taskId`; and the indexes on these.
- `sessionChats.claudePersistenceSeed` keeps old task ids (the Claude resume key) as a plain string.
- Removed old-id paths: a task id in a chat ref, mobile chat target, preview wake link, sandbox branch report, log project tag or proposal no longer resolves. Old `/projects/P/<task document id>` links (pre-July 2026) now show "not found"; `/projects/P/<task number>` still redirects through `legacyTaskNumber` (kept forever).
- `executeScheduledTask` takes only `sessionId`.
- Fixes found on the way: testing-arena issues already turned into a session can no longer be selected again (the list checked `taskId`), and the project chat log links each entry to its session again (it read `sourceTaskId`).
- `_agentTasks/` keeps its name: function paths such as `internal._agentTasks.settle.*` are named in workflows, scheduled jobs and MCP tool routes, so a rename would break in-flight jobs and touch about 40 files.

## Kept optional until a follow-up
Prod still holds these, so the schema keeps them (task ids are now `v.string()`) and `dataMigrations:clearTaskIdFields` clears them:
- `sessions.owner` (4 project previews): cleared by `dataMigrations:sessionOwnerMarkers`.
- `taskSubscribers.taskId` (2 rows whose task was deleted, no session: deleted), `githubWebhookEvents.taskId` (22), `queuedMessages` and `messages` `coordinatorLink.taskId` / `systemSender.taskId` (2 queued), `messages.sentToTask.taskId` and `threadTaskIds`, `sourceTaskId` and `sourceKind: "task"` on chat sources (9 feedback rows: their source is read again from the chat), `automationRuns.createdTaskId` and finding `taskId` / `duplicateOfTaskId`, and `repoEntityCounters` rows with `entityType: "agentTasks"` (10: deleted).

Follow-up (after both migrations ran): drop `sessions.owner`, those fields, the `"task"` chat entity kind and the `agentTasks` counter type, then the two migrations.

## Prod order
1. Before clearing anything, check no pending `taskWorkflow:executeScheduledTask` job carries a `taskId` arg. On 19 December 2026 there was one, due 20 December 2026 09:00 UTC; let it fire under PR 1 (it still reads the task row).
2. Dashboard: clear the `agentTasks` table (do not delete it: kept task-id fields still validate as strings either way).
3. Deploy backend, web and phone. Old phone builds that open a chat by an old task id get "not found".
4. Straight after the deploy: `npx convex run dataMigrations:run '{fn: "dataMigrations:sessionOwnerMarkers"}' --prod` (until it runs, the 4 project previews read as plain sessions).
5. `npx convex run dataMigrations:clearTaskIdFields --prod` and wait until it finishes.
6. Then the follow-up PR narrows the schema.
