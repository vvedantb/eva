# Chat data tools read every repo the asker can access

- `postgres_query`, `run_query`, `query_table`, `list_tables`, `get_document`, `count_table` and `supabase_*` now work on any repo the person can access. Before, a chat token was pinned to the chat's own repo. A call that names no repo reads the chat's own.
- The pin was a deliberate rule (2026-09-10), so it is replaced, not dropped. `entityAccess.resolveDataRepo` authorises another repo against the people who wrote in the open turn, at call time. It does not trust the token's user: a chat daemon keeps the token of whoever started it, so a teammate's message can run on the owner's token.
- `turns.askedBy` is now set on every chat turn, and kept by stall retries and background continuations. `turns.steeredBy` records other people whose messages were steered in; each of them needs access too.
- Still limited to their own repo: automation runs, chats with no open turn, and `supabase_get_anon_key`, because it returns a key.
- Supabase tools also appear when only another accessible repo has Supabase. `reposWithPostgresReplica` became `reposWithEnvVar`, which picks the repos to try.
