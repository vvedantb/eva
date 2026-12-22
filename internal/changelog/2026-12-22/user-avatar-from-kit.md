# Avatars and floating bars are glass, from the shared kit

## Before
- Eva drew its own user avatars on web and on the phone, with the colours in `@eva/shared/avatarTone`.
- The bulk action bar, the chat scroll button and the phone's tab bar had weaker glass than the composer and tabs.
- While Eva worked, the border beam's colours showed through the glass composer.

## After
- Web uses `UserAvatar` and `UserAvatarOverflow` from `@vvedantb/ui` 1.1.0. The phone uses the same two from `@vvedantb/native-ui` 1.1.0. Colours, initials and sizes are the same; the disc now has the lens glass.
- The bulk action bar, the chat scroll button, the phone's tab bar, tab pills and floating button have the composer's glass.
- The border beam draws only its 1px ring.

## Decisions
- Presence dots, the profile card and the user queries stay in Eva (`UserInitials`, `userPresence.ts`).
- The beam fix is in the kit, not in `globals.css`. It replaces #2251.
