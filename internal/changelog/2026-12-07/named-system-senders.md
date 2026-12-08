# System message lines name their sender

- MCP sends from Manager Ave show "Message from Ave"; sends from another agent show "Message from <its session title>".
- PR-watch wake-ups show "PR check update"; automation messages show "Automation: <automation title>".
- Sends with no known sender keep "Message via MCP"; Ave's agent updates keep "Agent update"; coordinator ↔ task lines do not change.
- A stored `systemSender` union on queued messages and message rows carries the sender through the queue to the chat, so web and phone read one shared label rule (`systemMessageLabel` in `@eva/shared`).
