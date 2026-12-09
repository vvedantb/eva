# Eva MCP tells agents when to use it

- Eva's MCP server now sends `instructions` on connect: what Eva is, when to call it unprompted, and which data tool reads which database.
- The instructions include each repo's routing rules, so agents no longer need to call `list_repos` first to see them.
- `supabase_execute_sql` now states that it runs as a read-only role. The upstream text about destructive statements needing confirmation is gone.
