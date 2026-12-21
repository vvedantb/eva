# Agent prompts name `get_agent_state` for mentioned chats

- A `#` mention of a session, quick task or project now tells the agent to call `get_agent_state` with its `kind` and `id`. That tool returns the chat's status, pull requests and recent messages. The old hint named `query_table` (the app database) and tools that do not read Eva chats.
- Removed `DATA_MENTION_TABLE`, which only that hint used.
