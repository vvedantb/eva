# Eva MCP: update_plan hidden in project chats, long tool descriptions shortened

- `update_plan` is now hidden from coordinator and project child task chats instead of listed and refused. The refuse path in `projectScope.ts` is removed, because no tool used it.
- Shortened `evaluate`, `render_ui`, `render_html`, `create_artifact`, `propose_session`, `restart_background_commands`, `get_preview_url`, `list_preview_tools` and `call_preview_tool` descriptions. Call rules are kept.
- Tool characters (name, description, JSON schema) per surface, before → after: session 141,962 → 140,110; quick task 141,962 → 140,110; child task 134,918 → 131,527; coordinator 146,380 → 142,989; Manager Ave 137,036 → 135,850.
- Hiding by surface (`COORDINATOR_ONLY_TOOLS`, child-only, session-only sets) already covered coordinator-only tools, `quiet_reply` and `report_to_coordinator`.
