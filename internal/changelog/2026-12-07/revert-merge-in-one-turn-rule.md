## Revert the "merge in one turn" task rule - 2026-12-07

- `CHILD_TASK_RULES` (`_sessions/sessionPrompt.ts`) no longer has the rule that made tasks open a PR, wait for CI and merge in one turn. Auto-merge was for one project only, not for every task.
- The chat prompt, task-run prompts and reopen note are back to "Eva opens its PR" and "Do NOT push", with no "unless the task asks you to merge" exception.
- Kept: `openTaskPr` still skips a branch with an open or merged PR (`findMergedPullRequestUrlForBranch`), so Eva's end-of-turn publish does not open a second PR.
