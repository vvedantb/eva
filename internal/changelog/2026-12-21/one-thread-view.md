# One thread view for chat threads and preview comments

- Web: `comments/ThreadView` is the only thread view. The Replies pane, the preview comments drawer and the in-preview popover all use it. Every post shows as a comment post: author, time and text.
- Phone: `ThreadPosts` and `ThreadComposer` in `src/chat/ThreadView.tsx` drive both the thread screen and the preview comments sheet.
- Backend: `threads.posts`, `threads.question`, `threads.reply` and `threads.answerQuestion` (in `_threads/thread.ts`) replace `messages.listReplies`, `execution.addReply` and the `previewComments` thread functions. The comments embed calls matching `…ByToken` twins.
- Every thread now answers all three question types: pinned, blocking and reply.
- Removed: `ReplyThreadView`, `PreviewCommentThread`, the phone `PreviewCommentMeta`, and `threadPendingQuestion`.
- `ThreadSummary` uses `UserInitials`, so the Radix avatar stays out of the comments bundle. The bundle is back under its 305 KiB gzip budget.
