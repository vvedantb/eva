# "New session" on a proposal card no longer makes a project

## Before
- Clicking "New session" on a `propose_session` card passed the proposing session as `fromSessionId` to `createSession`.
- `createSession` then ran `groupSpawnedSession`, which grouped both sessions into a new project.

## After
- `sessionProposals.start` (`_sessionProposals/proposals.ts`) creates a plain standalone session; the `owningSessionId` helper is gone.
- Agent `create_session` calls with `fromSessionId` still group as before.
