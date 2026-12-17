## Old quick-task links to a session redirect before the page draws - 2026-12-15

- An old `/quick-tasks/N` link whose task has a session now redirects in the Quick Tasks route loader (`redirectToQuickTaskSession`), before any page draws. No Quick Tasks spinner, and no 264 px push when the Sessions list sidebar opens.
- One backend read replaces the old two-step lookup (task, then `agentTasks.sessionPage`): `agentTasks.sessionPageByNumId` takes the link's repo path and task number. `quickTaskLinkHref` in `@eva/shared/quickTaskSessionPage` builds the address; web `quickTaskSessionPaths` uses the same rule.
- Cold link: the router draws nothing until its loaders end, and the Convex client signs in only after the root draws, so waiting for it deadlocked. The loader reads once over HTTP with Clerk's token (`queryBeforeDraw`, `getConvexToken` in the router context); a warm app reads through the live client.
- The page keeps a live check (`useQuickTaskSessionHref`), now one read beside the task read, for changes after load.
- Phone: `/open` reads the same query; a developer session's task record opens that session's chat.
- Measured (Chrome CDP 20x CPU, Convex WebSocket replies delayed 300 ms, layout-shift observer, local data): link to quick task 621, CLS 0.138 on main (one block moved 56→320 px) → 0.0032. Link to session record 1242 → 0.0002. The small remaining shifts are inside the session page and also occur on main.
