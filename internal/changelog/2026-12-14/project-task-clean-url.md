# Project task URL opens its tab; task full page deleted

## Before
- `/projects/P/T` opened a separate task full page with a back arrow.
- A task tab on the project page was `/projects/P/sandbox/<tab>?tasks=…&task=T`.
- Projects with no sandbox could not show a task tab; their Tasks list opened the full page.

## After
- `/projects/P/T` is the one URL for a project task: the project page with that task's tab open and selected.
- `?tasks=` holds the other open task tabs. The selected task leaves the list when it is last, so one open task is just `/projects/P/T`.
- A side panel tab other than the task's default is a path segment: `/projects/P/T/tasks`, `/projects/P/T/task-preview`, `/projects/P/T/task-browser`.
- Old links redirect: `…?task=T` (any project path) goes to `/projects/P/T`; `/projects/P/T/activity` goes to `/projects/P/T`.
- The task full page (`ProjectTaskView`) and its "Open full page" button are deleted.
- Projects with no sandbox show task tabs too; their Tasks list opens tabs.
- A link to this project's task URL in the coordinator chat opens the tab, like a quick task link.
- Backend notification, Needs you, exchange and phone chat links use the clean URL.
- `@eva/shared` has `projectTaskPath`, `projectTaskHref` and `parseProjectTaskHref`; the phone's `parseAppHref` and the Inbox use the parser, so old `?task=` links open the task on the phone too.

## Decisions
- The panel tab stays in the path, not in a query param, as the coordinator's `/sandbox/<tab>` does. Rejected: dropping the panel tab from the URL, which would lose it on reload.
- A click in the Tasks list still keeps the panel on Tasks, so its URL is `/projects/P/T/tasks` when the task has a PR or a running sandbox.
- Files and Agents from a task tab's chat open nothing now (the full page was their only home). A diff shows the task's Review tab.

## Follow-ups
- A task number that is not in the project shows Eva, not "Task not found".
- A task's files have no viewer on the project page.
