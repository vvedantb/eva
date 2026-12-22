# Drop the cleared task-id fields (B14 follow-up)

## Before
- After B14 PR 2, the schema kept the old task-id fields optional until `sessionOwnerMarkers` and `clearTaskIdFields` had cleared them in prod.
- The chat entity kind still had a `"task"` member that no stored row used.

## After
- Dropped from the schema: `sessions.owner` and its validator; `taskSubscribers.taskId`; `githubWebhookEvents.taskId`; `taskId` in `coordinatorLink`, `sentToTask` and the `projectUpdate` system sender; `messages.threadTaskIds`; `sourceTaskId` on chat sources; `automationRuns.createdTaskId`; finding `taskId` and `triage.duplicateOfTaskId`; the `"agentTasks"` counter type; and the `"task"` chat entity kind. No index used them. `sessionId` stays optional on these shapes.
- Removed the `sessionOwnerMarkers` migration, the `clearTaskIdFields` runner and its ten steps, and `_migrations/clearTaskIdFields.ts`.
- Code that branched on the `"task"` chat kind is gone. Old `eva/task-<id>` branches still resolve, through their own branch-kind list.
- Fixes found on the way: the sandbox status page links a project task to its project task page (it linked to `/quick-tasks/<session number>`); a PR body for a session outside a project links to the session (it linked to `/quick-tasks/<session id>`); project document and artifact lists show the task badge on rows from a task session again (they checked a `"task"` kind the backend no longer returns). `asProjectTaskSource` in `@eva/shared` does this for web and mobile.
- Kept: `legacyTaskNumber` and its redirect, `previewOf`, `aveThreadOf`, `claudePersistenceSeed`.

## Prod
- No migration needed. On 19 December 2026 prod held none of the dropped values (both migrations had run; `routedThreads` held no `"task"` source kind).
- The `agentTasks` table still holds 2,184 orphan rows in prod. It is not in the schema; clear it in the Convex dashboard.
