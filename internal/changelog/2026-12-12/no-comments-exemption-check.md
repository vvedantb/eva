# No-comments exemptions have to stay earned

## Before

- `.oxlintrc.json` turned `vvedantb/no-comments` off for 53 files.
- 46 of those files no longer had a banned comment, and `apps/mobile/src/ui/fonts.js` was gone.
- A new comment in an exempt file did not fail CI. Main has needed several follow-up commits just to make this rule pass again.

## After

- The override keeps the 6 files that still have a banned comment.
- `scripts/check-no-comments-exemptions.mjs` fails when an exemption path is missing or the file has no banned comment.
- CI runs that check. A comment in a file that left the list fails `vvedantb/no-comments` again.

## Research

- oxlint on the old list reported banned comments in 6 files only.
- The same check, run before the list was cut, named `fonts.js` and all 46 clean files.

## Decisions

- The 6 remaining files stay exempt. Their comments name stored fields and migrations; deleting them is a separate pass.
- The check reads the oxlint override and re-runs the no-comments rule, instead of a second hand-written allowlist.

## Follow-ups

- Remove a file from the override once its banned comments are gone, or this check fails.
