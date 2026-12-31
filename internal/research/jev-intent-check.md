# A1: Jev intent check

**Date:** 7 December 2026
**For:** B6 in `internal/plans/implemented/sessions-and-projects.md` (Jev reads intent from chat messages: review request, question, cancel review, reassign).
**Status:** Desk research, corrected on 7 December 2026. The first version missed that Eva already runs Jev in production through its own client; its no-go was wrong and is replaced below. No message was sent to any model for this report.

## Summary and recommendation

**Go: build B6 on Jev, through the client Eva already has (`evaluateDecision` in `packages/backend/convex/_jev/client.ts`).**

Why:
1. **Jev is already in production in Eva, on the same kind of text.** The shared client (`_jev/client.ts`, `schema.ts`, `answers.ts`, `images.ts`) backs scope checks (`_scopeCheck/*`), mention urgency routing (`_mentions/routingUrgency.ts`), routed-thread participant picking, automation triage (`_automations/triageMapping.ts`), task readiness, emoji suggestions, generative UI layout (`_generativeUi/compose.ts`) and the MCP `evaluate` tool. Chat text already goes to Jev for mention routing.
2. **The data path is the existing one.** Calls go through the Vercel AI Gateway with `zeroDataRetention: true` and a per-feature usage `tag` (`client.ts`). B6 adds no new vendor and no new data flow.
3. **It fits the task exactly.** `evaluateDecision` takes typed questions (choice, score, boolean) about one piece of state and returns answers with confidence (`metadata.typesafe.confidence`), which is what B6 needs to act only when sure and to offer Undo.
4. **Images and long context are available** if a review request ever needs a screenshot or a long thread: `images.ts` (up to 4 images), and `longContext` (the client currently raises the limit to 262k tokens; the 1M context the user mentioned needs TypeSafe's newer experimental header, which `client.ts` does not send yet).

The Claude Haiku 5.5 comparison below is kept for the record; it is no longer the recommendation.

## What Jev is

| Item | Finding | Source |
|---|---|---|
| Maker | TypeSafe AI, San Francisco; launched 15 September 2026 | TypeSafe blog; sanity.io; TrueFoundry |
| Kind | "System One" decision model: returns typed answers (choice, score, box), never free text | docs.typesafe.ai/introduction |
| API shape | One request = the state (text, JSON or images) + typed questions; questions run in parallel against the same state; a choice answer returns `choice`, `probabilities`, `confidence` | docs.typesafe.ai/introduction |
| Model id | `typesafe/jev`, responses report `jev-1.13.0` (Cloudflare); `typesafe-ai/jev` on Vercel AI Gateway | Cloudflare docs; web search summary |
| Context | 32,000 tokens (Cloudflare listing) | Cloudflare docs |
| Choice limit | Up to 255 options per choice question | web search summary (gist, firecrawl) |
| Latency | 70–500 ms, **TypeSafe-reported**, not independently measured | TrueFoundry |
| Price | $0.042 per 1M input tokens; output and cached input $0.00 (Cloudflare listing; TrueFoundry calls output pricing a vendor claim) | Cloudflare docs; TrueFoundry |
| Access | Early access behind a waitlist; one hosted API; no self-hosting | TrueFoundry |
| Auth, SDKs, rate limits | Not stated on the docs page read; third parties mention Python and TypeScript SDKs | docs.typesafe.ai/introduction; sanity.io |

## Data handling

Settled by existing use: Eva already sends chat text to Jev (mention urgency routing) through the AI Gateway with zero data retention requested per call. The vendor-policy concerns in the first version of this report (retention wording, region, waitlist) apply equally to today's production use and are not new to B6; if they need a fresh review, it is a review of Eva's existing Jev use, not a blocker specific to B6.

## Considered alternative: Claude Haiku 5.5 (not recommended now)

| Item | Claude Haiku 5.5 | Jev |
|---|---|---|
| Data path | Anthropic, already used by Eva (for example the recap model `anthropic/claude-haiku-5.5` in `packages/backend/convex/textGen.ts`, through `@ai-sdk/gateway`) | New processor: TypeSafe |
| Price (per 1M tokens) | $0.10 input, $0.50 output (Anthropic list price, cached 3 November 2026; up to 100K-token prompts) | $0.042 input, $0.00 output (Cloudflare listing) |
| Cost per message (estimate) | About 400 input + 20 output tokens ≈ $0.00005 | About 400 input tokens ≈ $0.00002 |
| Output | Structured output (JSON schema) | Typed choice with probabilities and confidence |
| Latency | Not measured here | 70–500 ms (vendor claim) |

The token counts are assumptions (a short message plus about 300 tokens of instructions and context), not measurements. At 10,000 classified messages a month, both cost well under $1.

Calibrated confidence is Jev's real advantage: it lets Eva act only when sure and otherwise show the manual header buttons. With Haiku, B6 should get the same effect by asking for a `confidence` field and an `unsure` option, and by showing Undo on every action (already in the plan).

## Test set (synthetic, for B6)

Labels: **review** (ask to review), **question** (asks the mentioned person something), **cancel** (withdraw a review), **reassign** (hand the review to someone else), **none** (no action). All names and content are invented.

| # | Message | Label |
|---|---|---|
| 1 | @Priya can you review this when you get a chance? | review |
| 2 | @Sam ready for review | review |
| 3 | @Priya could you take a look and approve if it's ok? | review |
| 4 | @Alex pls review the homepage changes before Friday | review |
| 5 | @Sam this is done, can you check it over? | review |
| 6 | @Priya mind giving this a once-over before I merge? | review |
| 7 | @Priya does the rating look right on mobile? | question |
| 8 | @Sam which branch should this go on? | question |
| 9 | @Alex is the CSV export meant to include archived rows? | question |
| 10 | @Priya what wording did the provider ask for? | question |
| 11 | @Sam can you check if the staging DB has the new column? | question |
| 12 | @Priya do you want the button left or right? | question |
| 13 | never mind, I'll fix the spacing first | cancel |
| 14 | cancel the review, found a bug | cancel |
| 15 | @Priya hold off on reviewing, still changing things | cancel |
| 16 | actually not ready yet, pulling this back | cancel |
| 17 | scrap that review request | cancel |
| 18 | @Sam can you take this review? I'm off tomorrow | reassign |
| 19 | @Alex could you review instead of me? | reassign |
| 20 | passing this review to @Sam | reassign |
| 21 | @Priya can you review this one instead of Sam? | reassign |
| 22 | @Alex you're better placed to review this, over to you | reassign |
| 23 | thanks, looks good | none |
| 24 | moved the rating above the address | none |
| 25 | fixed, pushed to the PR | none |
| 26 | @Priya thanks for the review! | none |
| 27 | the preview is slow today | none |
| 28 | @Sam fyi the build passed | none |
| 29 | @Priya review the copy, then I'll ask Sam to check the code | review |
| 30 | @Sam is this ready for review or still WIP? | question |

Hard cases on purpose: 11 and 30 contain "check" or "review" but are questions; 21 is a review request that also replaces a reviewer (count as reassign only when a review is already open); 26 and 28 mention someone without asking anything.

**How to measure:** run each candidate on the 30 messages, with the session state passed in (whether a review is open, and who the reviewer is), five times each. Report accuracy per label, a confusion table, and the share of wrong answers that came with high confidence. Bar for B6: at least 27 of 30 right, and no "review" or "cancel" fired on a "none" message. Extend the set with real phrasing only after B3, from users' own opted-in sessions, and only to the approved provider.

## What B6 needs

1. One call per qualifying message: `evaluateDecision({ state, questions }, { tag: "review-intent" })`, with `state` = the message text, the session's status, author, current reviewer and the mentioned people; one choice question with options `review_request`, `question`, `cancel_review`, `reassign`, `none`, plus a choice question for the target person when relevant.
2. Run it only on messages with an @mention, or in sessions with an open review (as the plan says).
3. Act only when the chosen option's confidence is above a threshold (start at 0.8, tune with the test set below); always show "· Undo"; otherwise treat a mention as a question and leave the header buttons.
4. Log intent, confidence and Undo use (no message text) to measure accuracy over time.
5. Reuse the routing in `_mentions/routingUrgency.ts` as the model: it already maps a Jev choice back to an action and falls back safely on unknown answers.

## Sources (all read 7 December 2026)

- TypeSafe docs, Introduction: https://docs.typesafe.ai/introduction (no date on page)
- Cloudflare Workers AI, Jev model page: https://developers.cloudflare.com/ai/models/typesafe/jev/ (no date on page)
- TrueFoundry, "TypeSafe AI's Jev: What 'System One Models' Actually Are": https://www.truefoundry.com/blog/typesafe-ai-jev (published 18 September 2026, updated 3 December 2026; TrueFoundry sells an AI gateway)
- Sanity glossary, "What is Jev?": https://www.sanity.io/glossary/jev-typesafe-ai-model
- Web search summary of third-party privacy write-ups (not primary sources; TypeSafe's own privacy policy and DPA could not be opened): https://befailproof.ai/jev/privacy-data-retention/, https://jevaiguide.com/faq/does-jev-train-on-your-data/, https://colchix.com/blog/can-european-enterprises-use-jev
- Anthropic model prices: Claude API skill model table, cached 3 November 2026
- Eva code: `packages/backend/convex/textGen.ts` (recap model on the AI Gateway)
