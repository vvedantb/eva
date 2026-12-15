# Eva MCP tells agents when to use it

## Before
- Eva's MCP server sent no `instructions`, so agents used Eva only when the user asked by name.
- Repo routing rules (which database holds what, prod or staging) appeared only after a `list_repos` call that nothing prompted.
- `supabase_execute_sql` passed on Supabase's text that destructive statements "may require confirmation", so agents thought writes were possible.

## After
- On connect, Eva sends about 1,050 characters of rules: use Eva unprompted for app data, call `list_repos` first, default to production, never write to production, do not look for deploy keys.
- The same text maps each data tool to its database (Convex, Postgres replica, Supabase).
- `supabase_execute_sql` says it runs as a read-only Postgres role.
- A test fails if the rules drop out of the first 2,000 characters.

## Research
- Eva already connects to Supabase with `read_only=true` and lists only read tools; only the description was wrong.
- Claude Code cuts the instructions block at about 2,000 characters.

## Decisions
- First version pasted each repo's routing text into the instructions. Rejected: the routing text pushed the rules past the cut. `list_repos` still returns it uncut.
- No lint rule: the risks are text length and content, not code patterns.
- No test for the Supabase description: it would need an export made only for the test, and `read_only=true` already enforces it.

## Follow-ups
- One repo's routing text in Eva settings says "With the CONVEX_DEPLOY_KEY…", which points agents at the key. The owner must reword it there.
- Clients must reconnect to Eva to get the instructions.
