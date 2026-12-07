# Blocked child tasks file an ask

- Only kind "ask" wakes the coordinator, so a blocker filed as "report" went unseen.
- The child task prompt and the `report_to_coordinator` tool description now share one wording (`REPORT_KIND_RULE`, `ASK_KIND_RULE` in `sessionPrompt.ts`): blockers and decisions use "ask".
