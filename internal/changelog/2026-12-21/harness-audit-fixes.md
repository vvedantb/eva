# Agent harness audit fixes

- Saved Claude chats get Eva's current instructions. Claude Code keeps a chat's first system prompt until compaction, so a `UserPromptSubmit` hook (`takeInstructionUpdate`) sends changed instructions once, with the next turn. Chats from before this change get them once too.
- Read-only runs are really read-only for file tools: `deniedTools` blocks Bash, Write, Edit and NotebookEdit when `allowedTools` leaves them out.
- The transcript shows "Request declined" or "Request declined, model changed" when the model refuses.
- The memory guard tells the agent which process it killed. The low-memory warning comes once each time memory goes low, not before every command.
- A chat recap that was cut off is dropped, not shown.
- An evaluation result with the wrong shape is an error, not a pass with no issues.
- Automations and evaluations get `report_broken_environment`, which writes to the Feedback page.
- Task and automation prompts no longer tell the agent to read files before editing them.
- Claude Haiku 5.5 has its own price row, at the rate for prompts up to 100K tokens. Longer prompts cost 5 times more, which the row does not cover.
