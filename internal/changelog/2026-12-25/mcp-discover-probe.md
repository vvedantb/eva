# Eva tools connect faster

- Before: Claude Code opens each connection by asking Eva's tool server a question it does not support (`server/discover`). Eva looked up Supabase and built every tool just to answer "method not found". Some answers missed the client's 5-second limit, so tools could arrive after the first request.
- After: Eva refuses that question straight away. The step after it, `initialize`, skips the Supabase lookup too.
- Decision: the server instructions now always mention Supabase, worded "supabase_* tools, when listed", so Eva does not need the lookup to write them. The tool list itself still shows Supabase tools only to repos that have them.
