# User avatars get a per-person tint

## Before
- Every initials avatar was the same flat accent disc (web `bg-accent-soft`, phone `theme.muted`). Unknown authors showed a grey "U".

## After
- `@eva/shared/avatarTone`: six pastel tones (blue, violet, orchid, pink, red, amber) plus a neutral grey. `avatarTone(name)` hashes the lowercased first name, so a person keeps one colour on every surface. `avatarToneStyle` gives a top-to-bottom gradient, a 1px darker edge, a white top highlight and a soft tinted glow, with dark same-hue initials.
- Web `InitialsAvatar` now takes `user` (not `initials`) and builds the initials and tone itself. `user={undefined}` shows a neutral person glyph. It replaces the "U" fallbacks in `UserMessageAvatar` and plan `ChatMessage`.
- Phone `ui/InitialsAvatar` uses the same tones (`experimental_backgroundImage` + `boxShadow`) and the same person glyph (react-native-svg).
- The presence dot on `UserInitials` moved from bottom-left to bottom-right.
- `/dev/ui-gallery?section=avatars` shows every state: tones, no user, sizes, presence and facepile.
- `userDisplayName` in `userInitials.ts` replaces the local `getUserName` copy; `previewAuthorInitials` is gone.

## Follow-ups
- The rail account button comes from `@vvedantb/ui` `SidebarAccountMenu`, which does not accept a custom avatar. It stays flat until the UI package exposes one.
- Check the phone avatars on a real iOS and Android device.
