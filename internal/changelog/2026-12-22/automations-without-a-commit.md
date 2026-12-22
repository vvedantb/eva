# Automations can finish without a commit

## Before

- A user-made automation that can edit code failed when it had nothing to change ("Agent finished without creating a new git commit"). Only built-in automations could finish without a commit.

## After

- Every automation can finish without a commit. The run shows as successful, its reply says why nothing changed, and no PR opens.
- The automation prompt tells the agent to commit nothing when there is nothing to change, and to commit every change it makes.
- `commitOptional`, `requireTaskCommit`, `REQUIRE_TASK_COMMIT` and the commit gate in the sandbox runner are gone. Automations were their only user.

## Decisions

- No per-automation switch: a run with nothing to do is normal for a scheduled check.
- Trade-off: an agent that should have made a change and did not now shows as successful. Its reply is on the run.
