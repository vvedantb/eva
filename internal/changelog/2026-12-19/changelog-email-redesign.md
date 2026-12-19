# Weekly changelog email redesign

## Before
- A row of four coloured category pills with "×N" counts under the heading.
- The top pick sat on an indigo tint, with bare 👍/👎 links that rendered blue in some clients.
- Extra new features were a two-column tile grid: uneven heights and an orphan tile on odd counts.
- Other changes were one table with a coloured pill per row, so the pill column was ragged.
- The rating and the footer sat in two separate grey bands at the bottom of the card.

## After
- `buildChangelogEmailHtml` in `packages/backend/convex/emailTemplates.ts` is one calm column: week label, larger title, a plain summary line ("4 new · 1 faster · 1 fixed · 1 improved").
- The top pick is a grey tone card with a "Try it" button (or "Open Eva" with no path) and "Yes" / "Not really" vote pills.
- Every other item sits under its category heading from `CHANGELOG_CATEGORIES` (the same headings as the in-app markdown), with "Try it →" on its own line.
- The email rating is a grey tone card at the end of the body, with labelled emoji pills.
- `wrapEmailLayout` drops `closingHtml` and the unused `.eva-stack` media query. The footer now sits under the card on the page background, for every email.

## Decisions
- Tone-based surfaces and neutral text, as in `docs/eva-ui.md`; brand colour only for the button, links and the "Top pick" label.
- Rejected: keeping the grid with equal-height tiles; tables cannot equalise heights reliably across mail clients.
