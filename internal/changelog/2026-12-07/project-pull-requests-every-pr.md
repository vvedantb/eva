# Project Tasks panel: every PR in Pull requests

- The Pull requests group in a project's Tasks panel shows every PR of every task, one row per PR, newest first. A reused task that opened several PRs now shows each one.
- Each row has the PR's own state colour, number and title (else the task title), the repo for a PR outside the project's repo, and "via #N" for its task.
- The rows come from the `pullRequests` table (`pullRequests.listForProject`): each task's own PRs and its linked repos' PRs, archived tasks included, for the tasks and repos the reader can open.
- Web and phone use the same `@eva/shared/projectView` helpers (`projectPullRequestsNewestFirst`, `projectPullRequestTitle`, `projectPullRequestLine`).
- `agentTasks.listByProject` no longer returns `repoPrs`; only this list read it.
