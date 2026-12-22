# Auto-resume chats and tasks after a usage limit

- Recognise Claude's "You've hit your 5-hour limit" and "weekly limit" errors. Before, these were not seen as usage limits, so no reset time was saved and nothing resumed.
- One shared classifier (`isUsageLimitError` in `@eva/shared/agentTurnLimits`) for the workflow and the sandbox callback.
- A usage-limit failure always stores a reset time: the stated one, or one hour later when the error names none.
- When a turn ends on a usage limit, Eva queues "Continue where you left off." in that chat. The queue holds it until just after the reset, then sends it. This covers sessions, tasks and the project coordinator. A task run resumes as a task run, so the project scheduler starts no second run.
- If the resume hits a limit again, the next resume waits for the new reset.
- The usage-limit card now says "Resumes at 18:10 UTC" (web and phone). "Cancel auto-resume" removes it.
