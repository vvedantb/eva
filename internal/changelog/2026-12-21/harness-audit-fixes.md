# Agent harness audit fixes

- Saved Claude chats get Eva's current instructions. Claude Code keeps a chat's first system prompt until compaction, so a `UserPromptSubmit` hook (`takeInstructionUpdate`) sends changed instructions once, with the next turn. Chats from before this change get them once too.
- Read-only runs are really read-only for file tools: `deniedTools` blocks Bash, Write, Edit and NotebookEdit when `allowedTools` leaves them out.
- The transcript shows "Request declined" or "Request declined, model changed" when the model refuses.
- The memory guard tells the agent which process it killed. The low-memory warning comes once each time memory goes low, not before every command.
- A chat recap that was cut off is dropped, not shown.
- Automations and evaluations get `report_broken_environment`, which writes to the Feedback page.
- Task and automation prompts no longer tell the agent to read files before editing them.
- Claude Haiku 5.5 has its own price row, at the rate for prompts up to 100K tokens. Longer prompts cost 5 times more, which the row does not cover.
- The rules for the dev server, preview link and Eva controls now reach a running chat when they change, on every provider. Codex, Cursor and OpenCode chats also get changed standard instructions. `platformInstructionsHash` compares them with what the chat last received, so an unchanged chat gets nothing extra.
