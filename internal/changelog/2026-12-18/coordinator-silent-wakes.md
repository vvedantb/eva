# Coordinator stays silent on automatic updates with nothing new

- On a "[project-update]" wake turn, the coordinator replies only for a decision or question, a PR to merge or review, a failure, a finished result or news the person asked for. Otherwise its whole reply is `[no-reply]` (`SILENT_REPLY` in `@eva/shared`). The wake footer and `COORDINATOR_RULES` say so.
- `saveResult` saves a successful wake turn whose reply is empty or only the token as exactly `[no-reply]` (`wakeTurnReply`); a turn with a pending question always shows. The turn settles as before.
- `visibleChatMessages` hides that reply (`isSilentReply`) on web and phone. The row stays in Convex.
- `wakeMessageLines` still parses wake rows stored with the old "reply in one line" footer.
