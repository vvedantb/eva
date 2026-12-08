# Coordinator chat: task screenshots and recordings

- When a project task's turn posts captures (the eva-capture harvest from `/tmp/repo/screenshots` and `/tmp/repo/recordings`), the coordinator chat gets one row from that task: "Shared 2 captures: a.png, b.webm". The row uses the same storage ids as the task's reply. Nothing is copied or uploaded again.
- The hook is in `messages.updateLastInternal` (the only writer of message media, called by `screenshots:attachMedia`). It calls `forwardTaskMediaToCoordinator` (`_projects/taskMedia.ts`). Only chats owned by a project task forward. User attachments (`attachmentStorageIds`) never forward.
- The row carries `coordinatorLink` (to_coordinator), so it joins the grouped "Messages from #N" line and shows in the task's exchange dialog.
- Under that line (or the single "Message from" line), web and phone show each task's captures: a link to the task, then the existing `AgentMedia` renderer (video player, image carousel and lightbox). Shared rule: `forwardedTaskMedia` in `@eva/shared/coordinatorExchange`.
- Media is attached after the turn's completion mutation, so the turn-end wake row already exists. The forward appends the file names to the task's undelivered turn-end wake, so the coordinator knows captures exist.
- No migration. Older captures are not backfilled.
