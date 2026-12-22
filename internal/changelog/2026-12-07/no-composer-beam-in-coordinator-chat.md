# No composer border beam in project coordinator chats

- The composer border beam no longer runs in a project's coordinator chat, where sends show at once. Sessions, quick tasks and child task chats keep it.
- The rule is `composerBeamActive` in `@eva/shared/instantSend`. The phone composer has no beam, so it needed no change.
