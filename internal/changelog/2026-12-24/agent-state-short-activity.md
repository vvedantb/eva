# Reading a busy agent no longer floods the coordinator

## Before
- `get_agent_state` cut each transcript message to 2,000 characters but returned the agent's live step log and draft reply whole.
- In 150 replies from 23 to 24 December 2026, saved step logs were 11k characters at the median, 86k at p90 and 613k at most.

## After
- `currentActivity` holds the total step count and the 8 newest steps, each detail cut to 200 characters, with no step output (`recentActivity` in `@eva/shared/liveActivity`).
- `currentContent` holds the last 2,000 characters of the draft reply.
- An open question is still returned whole, because the reader may have to answer it.
