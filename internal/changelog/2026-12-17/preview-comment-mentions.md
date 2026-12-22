# Preview comment card: @mentions

## Before

- The preview comment card had a plain text box. A typed "@Eva" woke Eva; teammates could not be mentioned.

## After

- Typing `@` in the card opens a picker with Eva and the repo's teammates, as in the chat composer. A pick is sent as the `@[Name](id)` token, so it notifies the person and routes like a chat mention: a teammate-only mention posts quietly and does not wake Eva.
- Works in the embedded preview, the project preview (React card) and the new-tab preview (injected card).
- Backend: the preview comments link gets a `people` op (the chat repo's teammates). `teamMembers.listRepoTeammates` holds the `listForRepo` rule for both. The comments list shows mentions as `@Name`.
- Shared: `mentionPicker.ts` holds the trigger, filter and pick rules with no backend types, so the injected script can bundle them. `mentionDraft.ts` is the plain-text draft that the comment cards and the phone composer share.

## Decisions

- The card keeps a textarea and shows a pick as `@Name` text, as the phone composer does. Rejected: the chat's chip editor, because the injected card cannot draw it and the parity check measures a textarea.
- Attachments moved to task #95.

## Follow-ups

- Run `pnpm preview:parity` with the dev server; it was not run in this change.
