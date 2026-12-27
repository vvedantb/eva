# Smaller heartbeats and indexed Inbox failures

## Before

- Heartbeats read the original prompt and rewrote the response so far along with large tool outputs.
- Inbox inspected open tasks to find failures even when all of them had succeeded.

## After

- Workers claim the staged prompt before the lease record keeps only its wake or continuation marker.
- Completed text blocks and large activity steps stay in reusable chunks. Readers reconstruct the response, including thread previews.
- Inbox looks up failed runs directly. Turn closure updates the index in the same transaction. Existing sessions use the previous lookup until backfilled.
