# Files in thread replies, and the "+" menu in comment composers

## Before

- Thread reply boxes took text only. This applied to the web preview comments drawer, the injected new-tab drawer, the phone comments sheet, and chat threads on web and phone.
- The preview comment card (React and injected) attached files through a paperclip button.

## After

- Every reply box takes files under the chat's rules (5 files, 10 MB each). People can paste images or use the "+" menu, and on web they can also drop files.
- The files are stored on the reply's chat message (`attachmentStorageIds`), as on any chat message. A reply that wakes Eva hands them to her turn.
- Threads show reply files through the display that #2042 added.
- The comment card and all reply boxes use the chat composer's "+" menu ("Add to message", then "Attach files") in place of the paperclip.
- Backend changes:
  - `previewComments.reply` takes optional `attachments`.
  - The `reply` op of the preview comments HTTP API takes optional `attachments`.
  - `addThreadReply` accepts a reply that has files and no text.

## Decisions

- The web reuses `ComposerPlusMenu`. Its Skills and Data submenus are now optional (`inserts`), and a comment composer leaves them out because they do not apply to a comment. The menu has no people item, so @mentions stay in the `@` picker.
- The menu copy and the paste rule live in `@eva/shared/attachmentLabels` (`COMPOSER_PLUS_MENU_COPY`, `pastedImageFiles`). Web, phone and the injected script all read them.
- The injected script cannot use React. Its card and drawer therefore share one vanilla module, `attachmentTray.ts`, for the "+" menu, file strip, paste and drop.
- The phone reuses `AttachButton`, which is the phone chat composer's "+".
- The gzipped preview proxy upload is 94.94 KiB (main: 94.27 KiB). The budget is 95 KiB, so it is nearly full.

## Follow-ups

- On the phone, a reply still needs text, because the kit's `PromptInput` will not submit an empty field. This is the same as the phone chat composer.
- The injected drawer reply box still has no @mention picker.
