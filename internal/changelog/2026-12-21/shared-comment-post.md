# One shared comment post for preview comments and Replies

## Before

- The comment header (avatar, name, time, dots menu) and its Reply / Copy link / Copy thread link items were built separately in `PreviewCommentCard`, `PreviewCommentThread` (`PostHeader`) and `ReplyThreadList`, and had already drifted: thread posts put the time next to the name.

## After

- `lib/components/comments/CommentPost.tsx` renders the context menu, the header and an optional card surface (`card`) around each post's body. All three places use it.
- `commentMenuItems({ onReply, messageHref, threadHref })` builds the shared items. `previewCommentHrefs` gives preview comments their absolute links, and the Replies list passes `messageLinkUrl` and `replyThreadLinkHref`.
- Every header puts the time on the right, before the dots. Eva's mark is 20 px, the same as the initials avatar, so `pl-7` reply bodies line up under the name.

## Decisions

- `CommentPost` takes link addresses rather than computing them, so the comments embed bundle does not pull in nuqs through `chat/messageLink`.
- The phone app's `PreviewCommentsSheet` still has its own `PostHeader`.
