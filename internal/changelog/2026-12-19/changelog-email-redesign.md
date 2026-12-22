# Weekly changelog email matches the app

## Before
- Emails used indigo, blue-grey text and 8px button corners. The app uses neutral greys, near-black pills and 16px surfaces.
- The changelog email had coloured category pills with counts, an uneven tile grid, and separate grey bands for the rating and footer.

## After
- `buildChangelogEmailHtml` (`packages/backend/convex/emailTemplates.ts`) mirrors the in-app `ChangelogDialog`: logo beside "What's New" and the week, soft grey surfaces, `CHANGELOG_CATEGORIES` headings, underlined "Try it" links, a black pill button.
- The email constants are the light theme tokens of `@vvedantb/ui` as hex, because mail clients do not support `oklch` or CSS variables.
- `renderButton`, `renderSecondaryButton` and `renderTextLink` follow the package button and link styles. Every Eva email uses them.
- `wrapEmailLayout` takes an optional `headerHtml`, drops `closingHtml`, and puts the footer under the card.

## Decisions
- One design source: the dialog users already see for the same content.
- Rejected: dark hero, serif editorial, colour blocks and compact two-column mockups. None matched the app.
