# A project task links only to its own PR, never the project's

- Tasks #130 and #132 were told their PR was vvedantb/eva#2027. That is the project's own merged PR (head `eva/project-…`, merged 17 Dec 2026), not theirs.
- Cause: `taskPrUrl` in `@eva/shared` returned the project's PR when a task had none yet. The task prompt ("This chat: Pull request"), `get_chat_context` and the MCP task rows all used it, so every new project task got #2027 until its own PR opened.
- `taskPrUrl` and `loadTaskPrUrl` are deleted. The prompt, `mcp/chatSelfQueries.ts`, `mcp/queries.ts` and the web task detail (`useTaskDetail`) use the task's own `prUrl`. A task with no PR reads "Pull request: none yet".
- Test: `projectCoordinator.test.ts` "a project task's pull request" fails on the old code (returns …/pull/2027).
