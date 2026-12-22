# User avatars get a per-person tint

## Before
- Every initials avatar was the same flat accent disc (web `bg-accent-soft`, phone `theme.muted`). Unknown authors showed a grey "U".

## After
- `@eva/shared/avatarTone`: `AVATAR_TONES`, one pastel tone for each of the 26 Appearance accents (`Record<AccentColor, AvatarTone>`, so a new accent needs a tone), plus a neutral grey for unknown users. `avatarTone(name)` hashes the lowercased first name, so a person keeps one colour on every surface. `avatarToneStyle` gives a top-to-bottom gradient, a 1px darker edge, a white top highlight and a soft tinted glow, with dark same-hue initials.
- Web `InitialsAvatar` now takes `user` (not `initials`) and builds the initials and tone itself. `user={undefined}` shows a neutral grey "?" (the same as a user with no name), so it does not look like a Zinc/Gray/Neutral person. It replaces the "U" fallbacks in `UserMessageAvatar` and plan `ChatMessage`.
- Phone `ui/InitialsAvatar` uses the same tones (`experimental_backgroundImage` + `boxShadow`) and the same "?" for no user.
- Glass edge (translucent 1px edge plus a faint inner light ring) and embossed initials (`AVATAR_TEXT_EMBOSS`), as in the reference.
- One initial at `sm` (web) and 16/20px (phone); two letters from `md` up.
- `OverflowAvatar` draws the facepile "+N" as a grey disc (`DocPresenceFacepile`).
- Presence is one state machine, `presenceOf` → `online | away | offline`, shared by the avatar dot and the profile card. Dot colours: teal-green, orange, grey. Never seen now shows a grey dot. The dot sits bottom-right.
- `/dev/ui-gallery?section=avatars` shows every state: tones, no user, sizes, presence and facepile.
- `userDisplayName` in `userInitials.ts` replaces the local `getUserName` copy; `previewAuthorInitials` is gone.

## Follow-ups
- The rail account button comes from `@vvedantb/ui` `SidebarAccountMenu`, which does not accept a custom avatar. It stays flat until the UI package exposes one.
- Check the phone avatars on a real iOS and Android device.
