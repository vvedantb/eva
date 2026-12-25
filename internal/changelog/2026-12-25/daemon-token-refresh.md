# Warm agents keep their "work is waiting" subscription after the token expires

## Before
- A daemon's subscription lasted one 15-minute token. After that the daemon polled `sessionWorkflow:claimPendingTurn` about 60 times a minute when idle and 234 times mid-turn.
- Bursts of 40 or more calls a minute made up 53,624 of 78,746 calls (68%) in two days (Axiom, 23–25 December 2026).

## After
- The subscription renews its token at minute 11 of 15 and stayed up for four token lifetimes: 4 calls a minute idle, 12 mid-turn.
- A socket stuck on an expired token is replaced within about 30 seconds.
- A failed renewal keeps the old token and waits up to 15 seconds, with jitter, before the next try.

## Research
- The socket did reopen, every 1 to 16 seconds, and was dropped each time. The server sends `AuthError` and closes TCP at once, so the client often gets `ECONNRESET` and never sees the message. Convex asks for a new token only on that message, so it resent the expired one for ever.
- Convex times the next refresh from the token's full lifetime, so a forced request must mint a token and not return a cached one.
- Isolated Convex backend, 60 minutes, real 15-minute tokens: message to claim fell from p50 292 ms to 21 ms for an idle daemon.

## Decisions
- Replace a stuck client rather than call `setAuth` again: a call during a sign-in can leave the socket stopped for good.
- A plain outage triggers no renewals, because the check acts only when the daemon holds a different token.

## Follow-ups
- Longer safety claims (5 s to 15 s mid-turn, 15 s to 60 s idle) would cut the remaining calls by 3 to 4 times.
- A daemon whose renewal ticket has expired still polls until it exits.
