# Project chats: no "Suggested for a new session" card

- `propose_session` is hidden from project coordinators and project child tasks (`PROJECT_HIDDEN_TOOLS` in `mcp/projectScope.ts`). `sessionProposals.create` also throws for a project chat or a task with a project, as a safety net.
- The "Eva controls" line and the Manager Ave follow-up line no longer name `propose_session` in project chats. The follow-up line moved from the static system prompt into the per-chat runtime section; sessions and quick tasks still get it.
- `COORDINATOR_RULES`: for work outside the project goal, the coordinator says so in one line and offers to add a task. It creates nothing until the person agrees.
- Rollout: live after the prod Convex deploy. No migration. Web and phone UI need no change.
