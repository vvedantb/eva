# PR hover cards open with the title at once

## Before
- The card on a pull request link in chat showed a spinner until GitHub answered: 1.03 s for half of the hovers, 2.03 s for one in ten (70 hovers, 23-25 Dec).
- If GitHub failed, the card said "Could not load this pull request."

## After
- The title, number and state come from Eva's own `pullRequests` row (`pullRequests.getStoredCard`). The author, diff size and time follow when GitHub answers.
- If GitHub fails, the card keeps the title and state.
- Links in a different letter case (`acme/web` for `Acme/Web`) find the stored PR too.

## Decisions
- GitHub's title and state win once they arrive, so a missed webhook corrects itself.
- The card shows no time until GitHub answers: the row's `updatedAt` is when Eva last wrote it, not when the PR changed.
- The bottom row keeps its height from the start, because the card opens upwards and would jump.
- The row is read only while the card is open. A caller who cannot read the row's repo gets nothing.
- PRs that Eva does not track load as before.
