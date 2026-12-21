# Project model budget

## Before

- A project's scheduler started every ready child task at once, with no cap on Opus.
- Child tasks always started on Sonnet unless the coordinator named a model.
- Eva's model could only be changed from her chat composer.

## After

- Each project has a Models section in its fields (web and phone): Eva's model, the default task model and "Opus tasks at once" (1 to 5).
- Defaults: Eva keeps the repo's default model, tasks start on Sonnet, and at most 2 Opus tasks run at once.
- The scheduler holds an Opus task while the cap is reached and starts later non-Opus tasks meanwhile. A task the coordinator put on Opus counts. The coordinator's one retry is refused while the cap is reached.
- The coordinator prompt states the budget in one line: "Default task model: Sonnet. At most 2 Opus tasks at once."

## Decisions

- Eva's model stays on her chat, the one place a chat's model lives. The field reads and writes that chat, so it never drifts from her composer picker. Rejected: a `coordinatorModel` project column, which would need syncing with the composer.
- A task counts as Opus by the model its next run uses: Eva's after a usage limit, else its chat's, else the project's task model.
- Only pending task runs hold an Opus slot. A run's end already reruns the scheduler, so a waiting task starts when a slot frees.
- No 0 or "no limit" choice: 0 would hold Opus tasks forever.

## Follow-ups

- A person's Run or a message to a task still starts it above the cap; only the scheduler and the coordinator's retry respect it.
