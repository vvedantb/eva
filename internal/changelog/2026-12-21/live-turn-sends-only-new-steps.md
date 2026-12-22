# A live turn sends only its new steps to the screen

## Before

- Every open chat, on web and phone, subscribed to `streaming.get`. Each change read and sent the whole turn again.
- `streaming:get` read 1.79 GB in 22,760 calls (Axiom, 18–21 December 2026).

## After

- `streaming.live` returns the part that changes: the newest steps, the text, the question and the ids of the finished chunks.
- `streaming.steps` returns one finished chunk of 8 steps. Each chunk has its own subscription, so it is sent once.
- Web and phone subscribe through one shared hook, `useStreamingActivity` (`@eva/shared/streamingActivityHooks`). Documents, automations, recaps and sandbox startup use it too.
- Session prefetch warms the chunks as well as the live row.

## Research

- Measured on the WebSocket in the local app with a 66 KB turn: one new step sends 1.6 to 8.4 KB, not the whole turn.
- The step count on screen never fell while chunks filled, including one beat that filled two chunks.
- The same hook ran with the phone's plain `convex/react` hooks: 39 renders for six beats, and no loop.

## Decisions

- One subscription per chunk, not one for all finished steps. A single one would send every old step again each time a chunk fills.
- A new chunk id arrives before its text. The hook shows the last whole value until both are in, so no step disappears.
- Each chunk stores its entity id, and `streaming.steps` runs the same access check as the live row.
- `streaming.get` stays for one-off reads (the preview wake page). Open tabs and older phone builds also keep working.
- The hook uses `useMemo`, because the React Compiler skips a hook that a factory makes.

## Follow-ups

- Opening a chat in the middle of a long turn needs one more round trip, unless the prefetch has warmed it.
- Compare `streaming:live` and `streaming:steps` with `streaming:get` in Axiom after the release.
