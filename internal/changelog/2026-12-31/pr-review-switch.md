# PR reviews are off until a repo turns them on

## Before
- Eva reviewed every PR of every repo once, with no switch. From 24 to 31 December 2026 that was 76 reviews and about 190 million tokens on the Cursor plan (production `prReviews` and `logs`).

## After
- "Review PRs automatically" is a switch per repo, in Repository settings on web and phone. It is off for every repo.
- `startPrReview` starts nothing while `prReviewEnabled` is not true.
- "Merge safe fixes automatically" needs the review. While reviews are off, Eva holds the fix and notifies the owner instead of waiting without end.

## Decisions
- Keep the reviewer: 25 of 69 reviewed PRs got a fix from it. Rejected: removal.
- Rejected: another model as the default. That moves the cost to another plan.
- Rejected: merging a fix that nobody reviewed, because the setting promises a safe fix.
