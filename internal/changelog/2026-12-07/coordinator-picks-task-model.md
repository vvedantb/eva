# Coordinator picks the model per task

- The project coordinator can pick the Claude model (sonnet, opus, haiku, fable) when it creates, batch-creates, starts or retries a task.
- The pick goes on the task's chat, so every later run of that task uses it; a later message keeps it unless the message names another model.
- The `model` argument carries the routing rule (sonnet for small low-risk work, opus for multi-file or risky work, fable for planning and design), so the coordinator reads it where it decides.
- Omitting the model keeps today's default (the coordinator's own model). Outside a coordinator chat, `create_task` and `create_tasks_batch` refuse `model` instead of ignoring it.
