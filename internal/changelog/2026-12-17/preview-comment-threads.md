# Preview comments drawer: threads

## Before

- Each drawer card opened its thread inline, under the card ("N replies" or "Reply").
- The card showed stored mention tokens as raw text (`@[Eva](id)`).
- A comment kept no page title.

## After

- The list shows top-level comments only (`previewComments.list` also skips rows with `replyTo`). Each card has "View N replies" or "Reply".
- Either opens a full-height thread view in the same drawer, on web (`PreviewCommentThread`) and in a direct link (`openThreadPane`):
  - Header: Back, previous and next comment (list order), close. Esc goes back to the list.
  - Root: initials avatar, name, time, element chip, text with mention chips, page card (title and path; opens the page when the preview shows another one), Eva's answer, Resolve.
  - Replies: avatar (Eva mark for Eva), name, time, text.
  - "Reply…" box pinned at the bottom. It posts with `previewComments.reply`, so the reply lands in the chat thread.
- Annotations store `pageTitle` (`document.title` when the element was picked). Old comments show the path only.
- Shared in `@eva/shared/previewComments`: `PreviewCommentsView`, `previewThreadStep`, `previewAuthorInitials`, `previewCommentTextParts`, and the new copy.

## API (unchanged except `pageTitle`)

- `previewComments.list` → comments with `replies` (count) and optional `pageTitle`.
- `previewComments.thread({ id })` → replies, oldest first.
- `previewComments.reply({ id, content })` → posts into the chat thread.

## Follow-ups

- Reactions, "(edited)" and per-reply resolve do not exist for comments, so the thread view leaves them out.
- The injected theme has no mention or accent-soft colours; the direct-link chips and avatars use `--active-bg` and `--muted`.
- `preview:parity` measures the list only, not the thread view.
