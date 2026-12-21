# A chat heartbeat writes only the steps that changed

## Before

- Each beat of a running turn read the whole live row and wrote the whole live row, however long the turn was.
- `turns:heartbeat` read 5.48 GB and wrote 2.68 GB in 40,602 calls (Axiom, 18–21 December 2026).
- A beat with no new output still wrote the row, only to show that the agent was alive.

## After

- Finished steps live in small rows of 8 (`streamingActivityChunks`). The live row keeps the newest steps, the text, the question and one hash per chunk.
- A beat writes only the chunks and fields that differ. A beat that changes nothing leaves the live row alone.
- The turn lease on `turns` is the only sign that an agent is alive. The timer on the live row is deleted.
- The sandbox protocol and the clients are unchanged. Old rows need no migration, because the new field is optional.

## Research

- A local turn of 114 KB: one new step reads 6.4 KB and writes 4.4 KB. The old code read about 230 KB and wrote 114 KB for it.
- Convex counts a full read of the old row for `patch`, `replace` and `delete`, so smaller reads alone would not help.
- The sandbox trims old steps in place near its size cap. That beat costs 20.1 KB read and 13.6 KB written.

## Decisions

- Chunks follow step positions, not character positions. A trimmed early step would otherwise shift every later chunk.
- The server compares hashes; the sandbox still sends the whole turn. Sending only changes would need a resync path after a lost beat.

## Follow-ups

- `streaming:get` still reads and sends the whole turn on each change (1.79 GB in the same three days).
- Compare `turns:heartbeat` in Axiom after the deploy. The figures above come from the local backend.
