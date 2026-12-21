# Eva text replies look like a teammate's messages

- A plain-text Eva reply now shows as a teammate's message in every chat (session, quick task, project) on web and phone: left side, the Eva mark as avatar at the bottom left, the name "Eva" above, and the teammate bubble (`bg-secondary`, square bottom-left corner). Web: `EvaTeammateTurn`, `TeammateBubbleRow`, `TeammateName` in `MessageBubble.tsx`. Phone: `EvaTeammateBubble` in `TeammateTurn.tsx`.
- One rule decides it, in `@eva/shared` (`isPlainTextReply`): text only, no step other than `response`, no code fence, no diff, no media, card, output, scope check or error. Inline code stays plain. Ave chat is unchanged.
- The "Project update" and task thread dialogs follow the same rule through `ViewedMessage`, which now takes `content` and draws the Markdown itself. `EvaChatReply` is removed.
