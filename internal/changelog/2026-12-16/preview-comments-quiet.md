# Preview comments are for the team unless they mention @Eva

- A preview comment (Eva's Preview tab or a direct link) now posts quietly in the chat and starts no turn. A comment that mentions Eva (the `@Eva` token, or "@Eva" typed in the card) still starts a turn, or queues behind one.
- One rule, `previewCommentRoute` in `@eva/shared/previewComments`: `postQuietPersonMessage` routes with it on the server, `annotationSender` uses it for the optimistic paint, and the direct-link card uses it for its notice.
- Card copy is shared: "Comment, or @Eva to make the change" and a "Comment" button (was "What should Eva change?" and "Send to Eva"). The no-token fallback still says "Copy for Eva".
- `EVA_MENTION_ID`, `mentionsEva` and `ChatMessageRoute` moved to the leaf module `evaMention.ts`, so the injected page script can use them without the backend types.
