# Search and @ mentions: session records never crowd out quick tasks; task chips open the session

- Search reads quick tasks page by page past session records (`takeMatching`), so up to 200 real tasks per app are searched, as before B1.
- The @ mention picker skips session records the same way; the session itself is still listed once.
- A quick task's mention chip opens `/sessions/N` directly (`mentions.getEntity` returns `sessionNumId`), not through the `/quick-tasks/N` redirect.
- No migration.
