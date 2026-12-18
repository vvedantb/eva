# Queued panel shows only messages a person wrote

- `queuedMessages.listByParent` drops every automatic send (PR-watch updates, routine runs, task and agent messages, project wake prompts), decided from the row's stored sender (`isAutomaticSend` in `@eva/shared`). It replaces the "[project-update]"-only check from #2125, so the panel and "N Queued" count person messages only.
- `isSystemSentMessage` now uses the same rule, so a user row with a stored `systemSender` never draws as the person's message in the chat.
