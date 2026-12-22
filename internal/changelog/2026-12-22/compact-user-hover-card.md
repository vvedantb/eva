# Compact user hover card

## Before
- The card had an empty banner, a 56px avatar with a white ring in dark mode, and small details spread over four rows.

## After
- `UserProfileHoverCardBody` shows a 40px avatar with a presence dot, then the name, role and presence on one line, and the email.
- Every user hover card on web changes: avatars, mention chips and the composer.
- The loading and "User not found" states use the same minimum height, so the card does not jump.
- A person with no name shows their email once, as the title.

## Decisions
- Matched the padding, type sizes and plain surface of `LinkPreviewCard`, so person and link cards look like one set.
- Removed the `xl` size of `UserInitials`: only this card used it.
- No phone change: the phone app has no hover card.
