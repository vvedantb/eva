# A1: Jev intent check

**Date:** 7 December 2026
**For:** B6 in `internal/plans/todo/sessions-and-projects.md` (Jev reads intent from chat messages: review request, question, cancel review, reassign).
**Status:** Desk research only. No message was sent to Jev or any other model: no key is available, and real chat text must not leave Eva for an unapproved vendor.

## Summary and recommendation

**No-go for Jev now. Build B6 with Claude Haiku 5.5 through the AI Gateway Eva already uses, behind the same interface, and re-check Jev later.**

Why:
1. **Data handling is not settled.** Sessions become private in B3, and they hold client work (for example NHS commissioning data). TypeSafe's privacy policy is dated 19 November 2025, ten months before Jev launched; it gives no retention period ("as long as reasonably necessary"), zero data retention only for enterprise customers by request, and no UK or EU region. We could not open the primary documents to confirm this (see Sources). Adding Jev adds a new subprocessor and needs a data protection review; Anthropic is already an approved provider for Eva's chat text.
2. **Access is early.** Third-party sources describe a waitlisted early access and a single hosted API, with no on-premises option. Jev is also listed on Vercel AI Gateway, OpenRouter and Cloudflare Workers AI; Eva already calls models through the AI Gateway, so the transport is easy, but the data still goes to TypeSafe.
3. **Accuracy and calibration are vendor claims.** TypeSafe claims parity with frontier models on decision tasks and calibrated confidence. No independent measurement was found; TrueFoundry notes the calibration claim is the one "no outside party has tested yet".
4. **Cost does not decide it.** Both options cost a fraction of a cent per message (below).

What would change the answer: a signed DPA with a written retention commitment (ideally zero retention) and a UK/EU processing option, plus Jev scoring at least as well as Haiku 5.5 on the test set below.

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

## Data handling (the deciding factor)

Primary TypeSafe documents could not be opened; these points come from third-party summaries and must be confirmed before any use:
- **Training:** quoted policy says prompts and input are not used to train or fine-tune models; one source notes the contract wording is "without Customer's prior consent".
- **Retention:** no fixed period; "as long as reasonably necessary". Zero data retention for enterprise customers only, by request (contact address differs between sources).
- **Region:** operated from the US West Coast; no EU, UK or Canada residency. The DPA reportedly includes EU standard contractual clauses.
- **Through a gateway:** the gateway's own policy also applies (Cloudflare lists zero data retention for its Jev listing).

For Eva this matters because B3 makes sessions private, and chat text includes client data. Under UK GDPR, a new processor for that text needs a DPA and a data protection impact assessment. Legal review is recommended before sending any client text to TypeSafe.

## The alternative: Claude Haiku 5.5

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

1. One classifier interface (`classifyMessageIntent(state, text) -> { intent, target?, confidence }`) so the model can change later without touching callers.
2. Run it only on messages with an @mention, or in sessions with an open review (as the plan says).
3. Act automatically only above a confidence threshold; always show "· Undo"; otherwise do nothing and leave the header buttons.
4. Log intent, confidence and Undo use (no message text) to measure accuracy over time.

## Sources (all read 7 December 2026)

- TypeSafe docs, Introduction: https://docs.typesafe.ai/introduction (no date on page)
- Cloudflare Workers AI, Jev model page: https://developers.cloudflare.com/ai/models/typesafe/jev/ (no date on page)
- TrueFoundry, "TypeSafe AI's Jev: What 'System One Models' Actually Are": https://www.truefoundry.com/blog/typesafe-ai-jev (published 18 September 2026, updated 3 December 2026; TrueFoundry sells an AI gateway)
- Sanity glossary, "What is Jev?": https://www.sanity.io/glossary/jev-typesafe-ai-model
- Web search summary of third-party privacy write-ups (not primary sources; TypeSafe's own privacy policy and DPA could not be opened): https://befailproof.ai/jev/privacy-data-retention/, https://jevaiguide.com/faq/does-jev-train-on-your-data/, https://colchix.com/blog/can-european-enterprises-use-jev
- Anthropic model prices: Claude API skill model table, cached 3 November 2026
- Eva code: `packages/backend/convex/textGen.ts` (recap model on the AI Gateway)
