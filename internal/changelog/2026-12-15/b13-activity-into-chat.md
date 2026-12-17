# Task activity moves into the chat

## Before
- Task field changes were rows in `taskActivity`. The Task tab showed them as an Activity list (web `ActivityTimeline`, phone `TaskActivity`) through `taskActivity.listByTask` and `buildTaskTimeline`.
- Automatic status changes made by runs were logged next to person edits.

## After
- A task field change is an event row in the task's main chat: `messages.taskEvent` (`field`, `oldValue`, `newValue`, `actorId`). The row has `role: "user"`, empty `content` and no `userId`.
- The chat shows a thin muted line between messages, on web and phone: "Priya changed status To do → In progress · 2m", "Priya changed description · 5m", "PR merged → Done · 1h". Two or more lines in a row fold into "3 changes · View".
- Written: person edits (`updateTask`, `updateStatus`) and the PR result (`settleTaskPrs`, no actor). Not written: status changes that a run causes (`reopen.ts`, source `auto`). Every caller of `logTaskEvent` passes a source: `person`, `pr` or `auto`.
- No line when the task has no session yet (a draft). Same-field edits by the same person within 5 minutes merge into the last line while it is still the newest row of the chat; a merge back to the start value removes the line.
- Eva does not see event rows. `listByParent` (and so MCP `get_chat_context`) leaves them out; the newest-row readers (`newestChatRows`) skip them: turn results, pending questions, stall and cancel handling, retries, scope check, usage-limit hold, inbox counts, previews, titles, recaps, composer prediction, model handoff, quiet replies, routed threads, fork, search, the jump rail. A thread cannot start on an event row.
- The Task tab keeps Subscribers; the Activity list is gone (web and phone).
- New query `messages.listTaskEvents` and index `messages.by_parent_and_task_event`. `taskActivity.listByTask`, `buildTaskTimeline` and `describeTaskActivity` are gone; `@eva/shared/taskEvents` has `describeTaskEvent`, `placeTaskEvents` and `useTaskEvents`.

## Order
The chat pages by `_creationTime`, and a migrated event row is new with an old `timestamp`. So event rows are not transcript rows: `listByParent` skips them and `listTaskEvents` serves them. The client (`placeTaskEvents`, shared) puts each line under the last loaded row created at or before its `timestamp`. A line older than every loaded row waits until no older history is left. Pagination, the tail and the live `since` query are unchanged.

## Migration
Run once after the backend deploy:

```
npx convex run dataMigrations:taskActivityToChat --prod
```

It copies each `taskActivity` row into its task's chat at its `createdAt` and marks it `movedToChat`. It skips tasks with no chat and status rows with no person (run-caused). Safe to re-run.

PR 2 (after the migration ran) drops the `taskActivity` table, `movedToChat`, the migration, and the `taskActivity` read in `backfilledCloseTimes` (`_agentTasks/closeTimes.ts`), which stays until then.
