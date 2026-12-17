# Scheduled project tasks

- The coordinator can start a task later: `create_task` and `create_tasks_batch` take `startAt`. The task waits in its own batch and starts at that time, even when the sandbox is stopped.
- When it starts, the coordinator gets one wake: "Scheduled task #N started".
- The coordinator moves a scheduled task with `update_scheduled_task`, cancels it with `cancel_scheduled_task` (the task is cancelled), or runs it now with `start_task`.
- Mark as Done and Delete cancel a project's scheduled tasks.
- Web and phone send the browser time zone with each chat message. The project keeps it, and the coordinator prompt shows the person's time zone, the local time and "scheduled · <time>" in its task table.
- New `projects.listScheduledTasks` and `projects.cancelScheduledTask` for the Tasks panel (UI follows).
- A scheduled task no longer counts as running: `ProjectTaskFacts.scheduled` is separate from `runPending`.
