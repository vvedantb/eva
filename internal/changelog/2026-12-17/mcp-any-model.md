# MCP tools pick any model in the catalog

- `create_task`, `create_tasks_batch`, `start_task`, `retry_task`, `send_chat_message`, `send_agent_message` and the automation tools accept short Claude names, catalog ids such as `cursor:grok-4.5`, and legacy aliases. One shared arg (`mcpModelArg`) parses them to the canonical model.
- An unknown model fails with the list of valid ids. It no longer runs on the default.
- A coordinator model pick moves the task's account to the new provider at once, as the composer picker does. The cross-provider handoff is unchanged.
