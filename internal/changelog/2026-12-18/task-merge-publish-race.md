# Tasks that merge their own PR no longer get "Failed to publish session branch"

- Cause (task #130, prod logs): the turn's result step closed the turn, the close saw the merged PR and settled the task to Done, and Done stopped the sandbox. The workflow's publish step ran 3 seconds later on a stopping sandbox and failed twice ("Sandbox ... is not running (status: stopping)", then "stopped").
- `taskRunPending` (`_agentTasks/settle.ts`) now also counts the last turn's workflow while it still runs its tail (publish, PR, linked repos). A turn close or a PR webhook in that window no longer settles the task or stops the sandbox.
- `sessionExecuteWorkflow` settles the task as its last step on every exit, passing its own workflow id so it does not block itself (`settleTaskAfterTurn` now takes `workflowId`).
- The old DB-only check is now `chatTurnOrQueuePending`, used by the coordinator's idle-task guard.
- Test: `projectCoordinator.test.ts` "a task that merges its own PR mid-turn" fails on the old code (task Done and sandbox stopping at turn close).
