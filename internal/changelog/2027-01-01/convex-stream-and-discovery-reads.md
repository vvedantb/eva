# Smaller live updates and repository lookups

## Before
- Every live update reread the completed pages of a turn. Short text could stay on the heartbeat record through many tool calls.
- Skill search read unavailable entries. Today scanned unrelated automations. Repository discovery loaded entire environments to check for individual keys.
- Some sessions still carried a second copy of the main chat's background agents.

## After
- Web and mobile subscribe to each completed page's chunk IDs and keep existing chunk subscriptions while a page loads.
- Tool streams move the first 512 characters of narration off the live record earlier. Text-only streams keep their existing layout.
- Available skills and active daily standups use dedicated indexes. Visible repository lists reuse the viewer's ordered access scope when available.
- MCP discovery checks Postgres and Supabase presence flags. Older environments and arbitrary keys retain the original lookup.
- Main chat creation transfers the roster. A separate migration verifies settled copies against the main chat before clearing them from older sessions.

## Research
- In a busy production window, 103 heartbeats used 563 KB and six personal session list queries read 258 KB.
- A local 240-step replay with one subscriber reduced live reads from 2,148,541 to 422,211 bytes, including page lookups. Combined I/O fell 44%.
- Five of 81 live sessions had matching rosters totaling about 24 KB of duplicate JSON.

## Decisions
- Keep 24-step pages. Shorter pages increased reference overhead enough to exceed the 2 KB heartbeat read budget on long turns.
- Preserve live permission checks for missing scopes, hidden repositories and sandbox callers. Each page checks the same access rules as its chunks.
- Keep credentials out of the new presence flags. The normal settings writes and existing provider backfill maintain them.
