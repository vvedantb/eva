# Reopen merged project tasks for follow-ups

- A message to a project task whose PR merged (the coordinator's `send_chat_message`, or a person in the task chat) reopens it, so a small follow-up in the same area does not need a new task.
- The reopened task keeps its chat history. It moves to a new branch (`eva/task-<id>-2`, then `-3`), starts from the latest main, and Eva opens a new primary PR. The merged PR stays in the task's PR list.
- The task leaves "Launched" while it works, goes to review when its run ends, and returns to "Launched" when the new PR merges. Cancelled and archived tasks do not reopen.
- A resumed sandbox fetches the latest base before it creates a new session branch, so the new branch never starts from an old main.
- Coordinator rule: send a new item to an existing task when its PR is open, or when its PR merged and the item is a small, related follow-up. Make a new task for large or unrelated work. `merge_task_into` accepts a reopened task.
- Child task rule: a reopened task starts from the latest main on a new branch and opens a new PR.
- Web and phone list a task's PR links newest first. The sort is in `projectTaskFacts` in `@eva/shared`.
