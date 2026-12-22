# Avatars use the accent each person picked

## Before
- An avatar's colour came from a hash of the first name. The rail account button was a flat disc from `@vvedantb/ui`.

## After
- `avatarTone(user)` uses `user.accentColor` (the person's Appearance accent), so everyone sees that colour. A saved Zinc gives a grey avatar. The name hash decides only for people who never saved an accent.
- User queries (`users.get`, `getMany`, `listAll`, `listTeamWithMembers`, `teamMembers.listRepoTeammates`) return `accentColor`. Comment, thread and reply authors carry `authorAccent` (`authorFields` / `authorOf` in `_previewComments/comments.ts`). Typing presence broadcasts `accentColor`.
- `avatarTone.test.ts` checks that every accent in `ACCENT_COLORS` gives its own avatar colour, and that the typing indicator keeps it.
- Web and phone pass it on in chat, mentions, replies, preview comments, typing and doc presence.
- `RailAccountMenu` is built from the public `Sidebar.Account*` parts and `SignOutDialog`, so the rail and its menu show our `InitialsAvatar`. This replaces the follow-up in `2026-12-19/tinted-user-avatars.md`.

## Follow-ups
- Check the phone avatars on a real iOS and Android device.
