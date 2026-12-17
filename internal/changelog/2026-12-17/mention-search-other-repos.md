# Search other repos from the `#` picker as you type

- `mentions.listData` lists the chat's repo only again, so opening the picker no longer reads every repo you can access.
- `mentions.searchOtherRepos` runs after 2 or more typed characters, 200 ms after the last keystroke. It returns up to 5 title matches per kind per repo from the new `search_title` indexes on `docs`, `sessions`, `projects` and `agentTasks`. A query that matches a repo's name lists that repo's newest rows.
- Web (`MentionEditor` `otherReposFrom`) and phone (`useMentionComposer`) share `useOtherRepoMentionData`.
