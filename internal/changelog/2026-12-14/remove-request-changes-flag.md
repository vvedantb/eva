# Remove the dead request-changes flag; rename the prompt block to Task comments

## Before
- `taskComments.create` took an optional `requestsChanges` arg. When true, it parked the comment id in `agentTasks.pendingChangeRequestCommentId` and sent a "changes requested" notification.
- No web or mobile screen and no eva MCP tool passed the arg, so the flag and the field were dead code.
- Every task comment reached the re-run prompt under "Change Requests (from reviewer)" and the PR body under "Change Requests", although most comments are not reviewer requests.

## After
- The `requestsChanges` arg and the `pendingChangeRequestCommentId` field are gone. A comment always sends the plain "New comment" notification.
- A task run shows the comment it was started from only when the caller passes `commentId`.
- The prompt block is now "Task comments". It says people left these comments, the agent should address them and keep the finished work.
- The PR body section is now "Task comments". Code names follow: `TaskCommentPromptInput`, `taskCommentSection`, `getTaskCommentContents`, `taskComments`.
- Every task comment still reaches the agent and the PR body, as before.

## Research
- Prod check on 14 Dec 2026: 0 of 1,991 `agentTasks` rows held `pendingChangeRequestCommentId`, so the schema drops the field with no migration.
- A repo-wide search found no caller that passed `requestsChanges`.

## Decisions
- Removed the arg with no compat shim, per the backend rule; old APKs never sent it.
- Removed the ADR line that justified the parked comment id, because the field no longer exists.
- Kept the `changes_requested` notification type in the enum and shared UI maps: old notification rows may still hold it.

## Follow-ups
- Nothing creates `changes_requested` notifications now. Check prod notification rows, then remove the type from the enum and `@eva/shared` maps.
- Open PR bodies keep the old "Change Requests" heading until they are rewritten.
