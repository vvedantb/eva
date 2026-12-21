# Cut tool tokens on every agent call

- Turn off the built-in Workflow, ScheduleWakeup and ListAgents tools for Eva agents. Prod logs show 0 uses in 501 replies over 48 hours.
- Mark five Eva MCP tools always-loaded (`_meta["anthropic/alwaysLoad"]`): log_entry, send_chat_message, report_to_coordinator, update_project_summary, quiet_reply. Agents no longer search for them first.
- Regenerate the callback script.
