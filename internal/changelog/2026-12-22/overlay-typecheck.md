# The preview overlay type check passes again

## Before
- Main CI failed from #2248: `userInitials.ts` imported the accent type, so the preview overlay checked the whole backend with its older ES2020 settings.

## After
- `userInitials.ts` imports nothing. The accent field is in `avatarTone.ts`, which is the only file that reads it.
