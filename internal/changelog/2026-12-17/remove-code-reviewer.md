# Remove the task Code Reviewer

## Before
- A task had a Code Reviewer (`agentTasks.assignedTo`), set from the new-task form, the task page, the card menu, the bulk bar and the phone sheets.
- The board and list filtered by it ("Code reviewer"), and the filter chip and the `assignee` URL parameter carried it.
- Setting it sent the reviewer a `task_assigned` notification and an "assignee" line in the task chat.
- A daily cron raised "Waiting for your review" for a quick task in review that its reviewer had not touched.

## After
- The Code Reviewer is gone from web and phone: the picker, the card and header menus, the bulk Assign actions (`AssignTasksModal`, "Assign to Me"), the filter and its chip, and the phone sheet and chips.
- `agentTasks.update`, `createQuickTask`, `activateDraft`, `listQuickTaskPage` and `countQuickTasks` no longer take `assignedTo` or `assignee`. Nothing sends `task_assigned` or writes an "assignee" task event.
- `remindWaiting` raises unanswered mentions only. The cron is now "3-day reminders for waiting mentions".
- Kept for old rows: the `task_assigned` notification type (with its appearance and routing rows), the "assignee" task event field (old chat lines still show a name), and `agentTasks.assignedTo` in the schema until the migration below has run.

## Migration
After the backend deploy, run:

`npx convex run dataMigrations:clearTaskAssignedTo --prod`

It unsets `assignedTo` on every task that has it. Safe to re-run. A follow-up removes `assignedTo` from the schema, `clearTaskAssignedTo` and the kept literals once the migration reports zero tasks left.
