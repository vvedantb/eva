# Project updates: Eva's reply shows in the chat; the Project update line is gone

- A "[project-update]" prompt never draws, on web or phone: `visibleChatMessages` hides it (`isProjectUpdate`). Eva's reply to it is a normal Eva message (teammate style for plain text, full width for tools, code or diffs).
- Deleted the "Project update · View" line and its modal (`ProjectUpdateLine` on web and phone), `projectUpdateEntries`, the `projectUpdate` system line kind, `PROJECT_UPDATE_LABEL`, `VIEW_UPDATE_LABEL`, `QUIET_REPLY_LABEL` and `isQuietReply`. Task threads no longer hold wake prompts or replies.
- Deleted the `quiet_reply` tool, `markQuietReply`, `clearOpenQuietReply` and their prompt lines: with no fold, the flag changed nothing (no notification or unread logic read it).
- Wake rows no longer store `systemSender.taskId`. The `quietReply` and `systemSender.taskId` schema fields stay for old rows until a migration clears them.
