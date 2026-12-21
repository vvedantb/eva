# Agents wait for work instead of polling

## Before
- Every warm agent asked Convex for work on a timer: each 250 ms mid-turn, each 50 ms after a turn, each 1,000 ms when idle.
- `sessionWorkflow:claimPendingTurn` ran 363,176 times in three days (Axiom, 18–21 December 2026). It was the largest total cost of any function.
- A message to an idle agent could wait up to 1,000 ms for the next poll.

## After
- Each daemon subscribes to `sessionWorkflow:hasPendingClaim` over a WebSocket and claims as soon as it turns true.
- A quiet daemon sends only a safety claim: every 5 s mid-turn, every 15 s when idle.
- With no live answer (socket down, sign-in failed, query failed) the daemon polls as before.

## Research
- Local Convex backend, idle chat, 6 s: 0 claims, where the old timer sends 6.
- Local Convex backend, busy chat, 6 s: 1 claim, where the loop turned 20 times.
- Work reached the daemon 66–93 ms after the write. The built bundle under Node 24 took 63–68 ms.

## Decisions
- `ClaimGate` only decides whether a poll reaches Convex. The loops keep their timers, because they also check for a new callback bundle.
- The query covers every field that a claim hands over, so a quiet answer always means there is nothing to collect.
- `BaseConvexClient` with the browser entry, not `ConvexClient`: the Node entry adds 135 KB of `ws` that Node 24 does not need.

## Follow-ups
- The callback bundle grew from 382 KB to 500 KB.
- Compare the `claimPendingTurn` call count in Axiom three days after the deploy.
