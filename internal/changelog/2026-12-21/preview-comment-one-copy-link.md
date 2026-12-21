# Preview comments: one Copy link that always lands on the thread

## Before

- Preview comments had both Copy link (the chat at that message) and Copy thread link (the Preview tab with the thread open). Replies only had Copy thread link.
- A thread link opened the Preview tab, but the thread showed only once the sandbox ran and the app loaded in the preview frame. With the sandbox asleep or the app compiling, the link showed nothing.

## After

- One Copy link everywhere (comment cards, thread posts, thread header, Replies list). "Copy thread link" is gone from `messageMenu`.
- A comment copies `…/preview?comment=<id>&message=<id>`; a reply adds `&reply=<replyId>`.
- `?comment=` opens the comments drawer on the thread when the preview is ready; `?reply=` scrolls to that reply and flashes it.
- `?message=` makes the chat beside the preview scroll to and flash the comment, with Eva's answer below it, so the link lands on the comment while the preview is asleep or loading.

## Architectural

- `previewCommentLinkHref` and `replyThreadLinkHref` in `@eva/shared/messageLink` take an optional `replyId`. `ThreadView` takes `linkHref(replyId?)` and `linkedReplyId`, so the drawer, the popover and the Replies pane all link to a thread or one reply. `commentMenuItems` takes one `linkHref`.
- `ChatMessageScroll` moved to its own file, so the comments UI bundle does not pull in `search-params` (and zod) through `chat/messageLink`. The bundle was regenerated.
