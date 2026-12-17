# Shorter chat log, panel and visual-decision instructions

- `CHAT_LOG_INSTRUCTION`, `CHAT_UI_INSTRUCTION` and `VISUAL_CHANGE_INSTRUCTION` keep each trigger but drop rules the `log_entry`, `render_ui`, `render_html` and `submit_feedback` tool descriptions already state.
- The chat system prompt went from 6,151 to 4,157 characters (−1,994) on every Claude call.
- A before/after test of four chat scenarios (feedback, decision log, comparison panel, visual choice) gave the same tool calls and equal log titles.
