# Compact user hover card

## Before
- The card had an empty banner, a 56px avatar with a white ring in dark mode, and small details spread over four rows.

## After
- `UserProfileHoverCardBody` shows a 40px avatar with a presence dot, then the name, role and presence on one line, and the email.
- Every user hover card on web changes: avatars, mention chips and the composer.
- The loading and "User not found" states use the same minimum height, so the card does not jump.
- A person with no name shows their email once, as the title.
- A soft wash in the person's avatar colour sits behind the header (`userAvatarTone`, so the two always match).
- When a teammate is online, a row shows where they are in Eva, with Follow / Stop following. It is hidden for yourself and for people who are away.

## Decisions
- `UserCardFooterContext` in `@eva/shared` holds the extra row. `AppShellChrome` fills it once, so every web card gets it without changes at each call site.
- Embedded pages and the preview comments overlay show no row, because Follow does not run there.
- `describeLocation` moved to `apps/web/src/lib/utils`, now that the team Activity tab and the card both use it.
- Matched the padding, type sizes and plain surface of `LinkPreviewCard`, so person and link cards look like one set.
- Removed the `xl` size of `UserInitials`: only this card used it.
- No phone change: the phone app has no hover card.
