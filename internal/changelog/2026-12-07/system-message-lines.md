# MCP and system messages show as a line, not a user bubble

- A user bubble now means a person typed it. Messages sent through MCP, automations, PR-watch wake-ups, project updates and Manager Ave's agent updates show as a centered muted line: "Message via MCP" or "Agent update", then "View message".
- Coordinator ↔ task messages use the same line ("Message from Eva coordinator" / "Message from #n task"); "View message" opens their exchange, as before.
- "View message" opens the text read-only in the thread panel over sessions, quick tasks and project chats (`?viewMessage=<messageId>`, `messages.systemMessageById`). Manager Ave's chat has no thread panel, so the text opens under the line.
- One rule for both apps: `isSystemSentMessage` and `systemMessageLabel` in `@eva/shared`. These rows no longer join bubble groups or count as a teammate's message. The phone pushes `/chat/[target]/message/[messageId]`.
- Named senders ("Message from Ave", "PR check update", "Automation: <name>") need a stored sender on the queued message; that follows once the coordinator send-without-queue work lands.
