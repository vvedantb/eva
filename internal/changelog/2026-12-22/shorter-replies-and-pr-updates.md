# Shorter replies and PR updates

## Before
- After a PR review comment, Eva's reply restated most of the review. One reply ran to roughly 300 words.
- A Role style replaced every default reply rule, including length. The Developer role sets no length, so its replies had no limit.

## After
- A PR-watch reply is about 60 words: what changed, then each decision as one numbered line with a recommendation.
- The length rule applies with or without a Role style. A Role style still sets content and writing style.

## Decisions
- Custom Instructions and chat rules still win over the default length, so a user can ask for longer replies.
- The PR-watch limit sits in the wake message (`buildPrWatchMessage`), because only those turns need a word count.
- The carepulse-ts Merge risk automation stays as it is; the user chose to leave it.

## Follow-ups
- These are prompt rules, not hard limits. Check real PR-watch replies after release.
