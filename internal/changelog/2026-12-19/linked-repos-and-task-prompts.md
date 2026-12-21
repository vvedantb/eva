# Linked repos commit themselves; task chats hold their description

## Before
- The linked-repos block told the agent to commit in each linked repo with `-m "task: <first 50 characters>"`, because nothing committed leftover work there.
- Every turn of a task chat repeated the full task description.
- Project child tasks were told to rebase when their base branch moved.

## After
- `pushLinkedRepoBranches` (`_sandbox_runtime/execution.ts`) commits leftover work in each linked repo checked out on its branch before it pushes, through the new `commitWorkingTree` in `_sandbox_runtime/git.ts` (also used by the manual commit-and-push). The linked-repos prompt block drops its commit line and says Eva commits and pushes.
- `taskOwnerPrompt` holds the task description while it is unchanged (`taskBriefHash` in the chat's held context) and sends it again after a change or a context compaction. Claude chats only.
- `childTaskRules` says to merge `origin/<base>` into the branch, not rebase, so Eva never has to force-push.
