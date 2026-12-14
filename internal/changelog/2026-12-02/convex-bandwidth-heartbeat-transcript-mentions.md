# Cut Convex bandwidth on heartbeats, chat transcripts and @-mentions

- Sandbox heartbeats send streamed text at most once a second, not every 150 ms. A new step, a finished step, a question or a turn's final flush still sends at once. Each full heartbeat rewrites the whole `streamingActivity` row (steps up to 600 KB plus all text).
- `renewTurnLease` drops its `findOpenTurn` read: `openTurn` closes any earlier open turn, so an open turn is always the entity's current one.
- Chat transcripts (web and phone) drop the tail subscription once the live rows land. Before, both re-ran on every message write.
- `mentions.listData` is fetched once per repo, not followed live (`@eva/shared/pointInTimeQuery`). A composer that mounts after a minute fetches again. Before, every composer re-ran it on each doc, session, project or task write.
