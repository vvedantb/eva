# Preview comments are threads

- Each preview comment shows who wrote it and its thread: "N replies" (the chat's `ThreadSummary`, with "N new") or Reply. The thread opens inside the comments drawer: replies, then a reply box with the teammate and `@Eva` mention picker (`ReplyComposer`, now taking `onSend`). Reading it marks it read.
- A reply is a chat thread reply (`addThreadReply`, extracted from `sessionWorkflow.addReply`): it notifies the thread and mentions, and wakes Eva only when it mentions her. Eva then reads the whole thread (#1976). The root's CSS selector now rides in that prompt, and Eva ends with the commit and leaves the thread for the person who raised it to resolve.
- New: `previewComments.thread`, `previewComments.reply` (chat's sticky model), and the direct-link ops `thread` and `reply` (`threadForUser`, `replyForUser`, scoped to the token's chat). A typed "@Eva" becomes the token (`withEvaMentionToken`).
- Direct link: the drawer shows the same thread with a plain reply box; it re-renders only when comments change, so a reply being typed survives the 3 s poll.
- Phone: the comments sheet shows the author and "N replies" or Reply, which opens the chat's thread screen.
