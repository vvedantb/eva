# Take back a preview comment, and clearer statuses

## Before
- A sent preview comment could only be resolved, never taken back.
- "Queued" meant two things: Eva had not received the comment, or a session had the work but had not started.
- In a project chat, an @Eva comment sent while Eva was busy showed twice in the drawer.

## After
- Delete is in the menu of your own comment (a bin button on the phone) while it is not sent yet, or while it is a note without @Eva that has no replies and that Eva has not read. Its files and mention notifications go too.
- In a project, a comment to a busy Eva says "Not sent yet" and has Delete until she picks it up. Comments sent close together go to her as one message; Delete takes out only yours.
- Once Eva has your comment, its thread offers "Cancel this" while work is open, or "Undo this" after she answers. The chip writes the request to @Eva in the reply box; you send it.
- A cancel reaches Eva mid-turn when she is working on that comment.
- If Eva takes the comment first, it stays and a message says it is too late.
- The two states are now "Not sent yet" and "Assigned". Hover a status, or tap it on the phone, to see what it means.
- A project comment shows once.
- Escape in a comment's menu closes the menu, not the whole drawer.

## Architectural
- `_previewComments/remove.ts` holds the rule for both the `canDelete` flag and the mutation. `previewComments.removeByToken` is its twin for direct preview links.
- An instant-send queue row keeps `sentContents` beside `sentMessageIds`, so `takeOutSend` can remove one send from a joined row.
- `threads.reply` takes `steer`: it uses the queue's Steer only when the open turn answers that thread.
- `previewCommentStatus` returns `{ label, hint }`, shared by web and phone.
