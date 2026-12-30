# Lower last-seen traffic

## Before
- Each web tab joined a global presence room, subscribed to an unused list of members and sent a heartbeat every ten seconds.

## After
- A visible tab sends its path and last-seen time together. The server tells it when the next timestamp is due.
- Hidden tabs pause updates. Typing indicators, cursors and sandbox activity keep their own live rooms.

## Research
- Presence lists accounted for 90,559 bytes in 130 production calls sampled after the project backfill. The global list had no consumer.

## Decisions
- Keep the two-minute write interval across navigation. A periodic refresh leaves the last reported path intact.
