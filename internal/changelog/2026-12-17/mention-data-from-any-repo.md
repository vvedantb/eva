# Mention data from any repo you can access

- The `#` picker lists the chat's repo first, then the newest 25 docs, sessions, projects and quick tasks per kind from each other repo you can access. These rows show a pill with the kind icon and the repo name. Typing a repo name filters to that repo. This works on web and phone.
- `mentions.getEntity` takes only the id. It checks access to the entity's own repo and returns that repo's `repoPath`, so chips open and preview there.
- Agent prompts resolve a mention when the sandbox owner (`session.userId`, `task.createdBy`) can access its repo. A row from another repo gives its `owner/name`. `_mentions/findEntity.ts` is the single lookup for both paths.
- Repo database access (Convex, Postgres, Supabase) and system skills stay pinned to the sandbox's own repo.
