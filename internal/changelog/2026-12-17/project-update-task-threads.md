# Project chat: one collapsed thread per task

- Automatic rows about one task in a coordinator chat (Eva's sends to it, its reports, project updates about it alone, and Eva's quiet replies to those) now show as one thread row per task, at the task's latest row. Web and phone.
- Collapsed: task name (links to the task) · latest status line · View. View shows the rows as a short conversation, oldest first.
- Full Eva replies, failures, questions and people's messages stay in the main chat. Updates about several tasks or none (batch ends, routines) keep the "Project update" line and the "N updates" fold.
- Backend: `systemSender: { kind: "projectUpdate", taskId? }` names the task when every line of a wake is about one task. The wake message format moved to `@eva/shared/projectUpdates`.
- Grouping: `findUpdateFolds` returns `threads` (`@eva/shared` `teammateMessages`).
- No migration: the new field is optional. Old updates have no task id and keep their line.
