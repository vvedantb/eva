# Preview comment card takes attachments

## Before

- The preview comment card took text only. Screenshots or files had to go through the chat composer in a second message.

## After

- The comment card takes attachments in all previews: the embedded and project previews (React card) and a new-tab sandbox link (injected card).
  - Paste an image into the note.
  - Drop files of any type onto the card.
  - Pick files with the paperclip button at the left of the actions row.
- Attachments show above the note with the chat composer's look: 64px image thumbnails and file chips, each with a remove button.
- On send, the files upload and are stored on the comment's chat message as `attachmentStorageIds`, the same as a chat message. The chat shows them, and Eva gets them in the sandbox.
- The limits are the chat's: 5 files, 10 MB each. `splitAttachmentFiles` in `@eva/shared` now holds that rule for every composer.
- Backend:
  - `POST /preview-comments/upload` (token auth) returns a one-time storage upload URL.
  - `/preview-comments/send` takes `attachments` (storage ids, at most 5).
  - `previewComments.sendForUser` takes `attachments`.
  - `AnnotationSubmit` takes the uploaded ids as a fourth argument.

## Decisions

- The React card wraps itself in `PromptInputProvider`, so it reuses `ChatAttachmentPreview` and the chat upload path without new state code.
- Paste takes images only, as in the chat composer. Drop and the paperclip button take any file type.
- The "Copy for Eva" card (a link with no Eva session) takes no files, because it cannot copy them.
- The injected card shows one generic file icon for all non-image files. The React card uses the per-type icons.
