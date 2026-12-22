# Cleanup: comment tables and the old quick task shape

## Before
- B10 kept the `taskComments`, `taskReactions` and `docComments` tables, `notifications.commentId`, the `comment_added` and `comment_reply` literals, the comment draft fields and `docs.pendingAgentCommentIds` until its migration ran.
- B11 kept readers for a quick task whose session was still owned by its task (`isOldQuickTaskSession`, `_sessions/quickTaskSession.ts`, `filterListedSessions`, the `kind: "task"` case of shared `sessionTaskId`) until `quickTasksToSessions` ran.

## After
- The three tables, `notifications.commentId`, the two literals and their routing and appearance rows, `drafts` `kind: "taskComment"` / `taskId` / `parentCommentId` (and the `by_user_and_task` index), `docs.pendingAgentCommentIds` and `reactionTargetValidator` are gone.
- Removed migrations: `commentsToReplies`, `retargetCommentNotifications`, `dropTaskReactions`, `dropTaskCommentDrafts`, `runCommentsToReplies`, B11's `quickTasksToSessions` and the clear step (`drainTaskComments`, `drainDocComments`, `clearDocPendingAgentComments`, `dropStaleCommentNotifications`, `dropCommentDrafts`, `runClearCommentData`), with `_migrations/commentsToReplies.ts` and both tests.
- `owner.kind = "task"` means a project task only. The Sessions list reads standalone sessions from the index alone. `sessions.update`, `markDone` and `reopen` take the standalone path only. Shared `sessionTaskId` returns a standalone session's record only, so the web `SessionTaskPage` lost its project fallback.
- The one live use of `quickTaskToSession`, a task moved out of its project in `agentTasks.update`, is now `taskLeavesProject` (`_sessions/leaveProject.ts`), with a test in `addSessionToProject.test.ts`.
- Kept: the web `/quick-tasks` redirect routes and `LegacyDocCommentMark`.

## Prod order
Convex fails a schema push when a stored document still has a removed field or literal. A removed table with rows does not fail the push, but its rows stay behind with no schema, so this repo empties a table before it drops it.

1. Deploy B10 (#1958) and B11 (#1959) with the phone release.
2. `npx convex run dataMigrations:runCommentsToReplies --prod` and wait until it finishes.
3. `npx convex run dataMigrations:quickTasksToSessions --prod`
4. `npx convex run dataMigrations:runClearCommentData --prod` (added to B11). It deletes the moved task comments, every doc comment, notifications that still name a comment or a comment type, and drafts with a comment field, and it unsets `docs.pendingAgentCommentIds`.
5. Check in the dashboard (prod) that `taskComments`, `taskReactions` and `docComments` are empty, and that no live session with `owner.kind = "task"` belongs to a task with no `projectId`. `quickTasksToSessions` skips drafts, so a draft that already had a session would keep the old shape and leave the Sessions list. A live comment left in `taskComments` means step 2 did not finish: run it again, then step 4.
6. Deploy this PR. If the push fails on a document, clear that document and push again. Then delete the three empty tables in the dashboard if they still show.
