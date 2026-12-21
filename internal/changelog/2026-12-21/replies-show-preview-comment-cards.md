# Replies shows preview comments as their full card

## Before

- A preview comment with replies showed in Replies as a plain text post, with no snapshot, page, Resolve or reply time.
- Replies sorted by latest reply but showed the time the thread started, so "Newest first" looked unsorted.

## After

- `messages.listThreadSummaries` returns `{ kind: "chat" }` or `{ kind: "preview", comment }`; Replies renders a preview thread with the drawer's card (web `PreviewCommentCard`, phone `CommentCard`) and a page chip that opens the preview.
- "N replies" shows the latest reply time, in Replies, chat messages and the drawer, on web and phone.
- The preview comment builder moved to `convex/_previewComments/comments.ts`, shared by the drawer and Replies.
