# Preview pins show an unread Eva reply

## Before

- A preview comment pin looked the same before and after Eva answered, so you could not see which threads had a new answer.
- `threads.markRead` only moved `lastReadAt` up to the newest thread reply, and only for an existing participant row. Eva's answers to preview comments live in the main chat (`answerId` / `replyQuote`), so they never counted.

## After

- `previewComments.list` returns `unread` per comment: Eva's latest finished post is newer than the caller's `lastReadAt`, for the caller's own comment or a thread they are in.
- Unread pins fill with the primary colour and get a small primary dot, on both the Eva preview and the direct link overlay.
- `markThreadRead` reads up to now, and the root's author joins the thread on first read, so opening the thread clears the pin.
- `useThreadReadState` takes `evaUnread`, so an Eva answer that finishes while the thread is open is marked read too.

## Decisions

- Primary fill plus dot, picked over a dot only or a border colour only, for the strongest signal.
- Reuse `threadParticipants` instead of a new read table for preview comments.
