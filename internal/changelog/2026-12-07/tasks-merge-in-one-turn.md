## Project tasks merge in one turn when asked - 2026-12-07

- `CHILD_TASK_RULES` (`_sessions/sessionPrompt.ts`) has a new rule. When the task or coordinator asks to merge, the agent pushes, opens the PR itself (not a draft) or marks it ready, waits with `gh pr checks <n> --watch`, then merges in the same turn.
- Chat prompt (`_sessions/prompts.ts`), task-run prompt (`_agentTasks/prompts.ts`, `uiImplementationPrompt.ts`) and the reopen note now say Eva opens the PR only if the agent did not. They allow push and `gh pr create` only when the task asks to merge.
- Fix: `openTaskPr` (used by `ensureTaskChatPr` at the end of a task chat turn) skips a branch whose PR already merged. A squash merge leaves the branch ahead of base, so Eva used to open a second PR. New helper `findMergedPullRequestUrlForBranch` in `_github/pullRequestWrite.ts`.
- An open PR the agent opened was already reused (`findOpenPullRequestForBranch`), so no duplicate there.
