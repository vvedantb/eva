# Eva MCP tells agents when to use it

- Eva's MCP server now sends short `instructions` on connect: when to use Eva unprompted, call `list_repos` first, default to production, never write to production, and which data tool reads which database.
- Repo routing text stays in `list_repos`, so clients that cut instructions at about 2,000 characters keep the rules.
- `supabase_execute_sql` now states that it runs as a read-only role. The upstream text about destructive statements needing confirmation is gone.
