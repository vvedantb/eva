# Routines in sessions

## Before
- Only a project's coordinator could have routines. A standalone session had no way to repeat work in its own chat.

## After
- A standalone session has a Routines tab on web and phone: the same rows, on/off switch and Delete as a project.
- Ask Eva in the chat ("every weekday at 9, check…", "when the PR merges…") and it creates the routine.
- Each run posts the routine's prompt in that session's chat, wakes the sandbox when needed, and shows as a "Routine: name" line.
- A run is skipped when the session is done, when the last run still waits in the queue, or when its check finds nothing.
- Routine labels say "a PR", not "a project PR", because both owners share them.

## Decisions
- One table and one scheduler for both owners. `projectRoutines` rows hold a `projectId` or a `sessionId`, so existing rows need no migration.
- The table name and `_projects/routineRun.tickRoutine` stay: live crons call that path.
- A session inside a project gets no routines of its own, because its coordinator owns repeated work. A routine turns off with a chat note at its next scheduled run after the session joins a project.
- The person's last known time zone is kept on the user, so a cron reads in local time. When it is unknown, the tool asks for it instead of using UTC.
- `api.projects.*Routine*` moved to `api.routines`. Old phone builds lose the Routines tab until they update.
