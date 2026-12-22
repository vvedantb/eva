# Coordinator chat: no task cards; task links show status on hover

- The project coordinator chat no longer shows a task card after `create_task`, `create_tasks_batch`, `start_task`, `retry_task`, `send_chat_message` or `merge_task_into`. Web and phone.
- `COORDINATOR_RULES` tells the coordinator to name each task as a link to its path, for example `[#644 Phone parity](/owner/repo/quick-tasks/644)`.
- Web: the hover card of an Eva task link shows a project task's live status icon and stage ("In review") in its pill, from `projectTaskLinkStatus` in `@eva/shared/projectView`. Any task with a PR shows a "PR #N" chip that opens the PR. `mentions.getEntity` now returns a task's `projectId` and `prUrl`.
- Phone: a tap on a task link opens it, as before.
- Backend: `projects.listChatTaskCards`, `linkTaskToTurn` and `_projects/chatTaskCards.ts` are gone. Task batches no longer store a turn `messageId`.
- Migrations to run once after the deploy: `dataMigrations:drainProjectChatTaskLinks` and `dataMigrations:clearTaskBatchMessageIds`. Then drop the `projectChatTaskLinks` table and `projectTaskBatches.messageId` with `schema-narrowing-ok` markers.
