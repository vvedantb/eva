# Coordinator sees real task findings, not sandbox alerts

- `get_agent_state` with `transcriptTail: N` returns the last N real user and assistant messages. System alerts (sandbox started, paused, reconnected, startup unfinished, error banners) are left out, so they no longer push a task's findings out of the tail.
- The rule lives in one shared helper (`agentTranscriptTail`, `isAgentTranscriptMessage` in `@eva/shared`), keyed on the `isSystemAlert` flag, not on the text.
- The coordinator's task table (and `list_agents` with scope "project") shows an open task's latest real reply, cut to 300 characters, when the task has no open ask and no new report. Before, a task added from an existing session, or one that never called `report_to_coordinator`, showed nothing there.
