# Replies list cards match the preview comment cards

## Before

- Replies list cards showed bare initials, no author name and a 6-word preview.
- Cards used `bg-surface-secondary`, so the `bg-accent-soft` avatar circles nearly disappeared and reply avatars ran together ("KEZS").

## After

- `messages.listThreadSummaries` returns `author` (display name, or "Eva") and a 60-word `preview` from the new `threadCardText`, which shows only the feedback for preview comments.
- Web `ReplyThreadRows` copies the `PreviewCommentCard` layout: `bg-card` with `smooth-shadow-ring`, avatar, name, time on the right, and text clamped to 4 lines.
- The phone `ProjectReplies` shows the author name, the time on the right and 4 lines of text.
- Replies list cards have the drawer cards' dots button and right-click menu: Reply in thread, Copy message, Copy as markdown, Copy link and Copy thread link. `listThreadSummaries` returns the full root `content` (via `threadRootContent`) for the copy actions, and the shared `replyThreadLinkHref` builds the `?thread=` link.
