Job prompts, system skills and MCP tool descriptions: fixes from the prompt review.

- Bug: mention-responder and memory-dreaming automations failed when they finished without a commit. `SystemAutomationDefinition.commitOptional` turns off `requireTaskCommit` for them.
- Correction to `linked-repos-and-task-prompts.md`: task runs are chat turns (`taskRunTurn` → `queueTaskRunMessage`), so `persistTurnWork` commits their leftovers too.
- Task runs: `buildImplementationPrompt` takes an object and drops the blocks `buildEditPrompt` already adds (root directory, System Prompt, readable repos, memory, linked repos, screenshots). Removed the dead `projectContext`. Push and `gh pr` are allowed when asked. The typecheck step commits even when errors remain. The conflict run uses `git commit --no-edit`.
- Read-only automations, arena and evaluation prompts use `buildReadOnlyRootDirectoryInstruction`.
- Event presets: CI and review fixes commit only (Eva pushes); issue fixes put "Closes #N" in the commit message; alert fixes name the monitor in the summary.
- Skills: `eva-plan` publishes through `update_plan` (sessions) or chat/Eva doc, not `plan.md`. `eva-resolve-conflicts` and `eva-grab-proof` have real steps. `eva-capture` and `eva-setup` call `start_dev_server` and never start one. `eva-extract-pr` commits pending work first.
- MCP: `watch_pull_request` no longer claims passing checks wake the chat. `delete_routine` needs `confirmed`. `start_sandbox` states the real gate (quick tasks only). Shorter model, repo id and environment arg descriptions.
