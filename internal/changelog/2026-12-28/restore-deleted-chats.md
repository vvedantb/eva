# Restore on the link of a deleted chat

## Before

- The link of a deleted chat said "This session does not exist", or "Not found" on the phone. A deleted chat in a project opened read-only.
- Only the short Undo message, or an agent, could restore a chat. Nothing showed how long its files stay.

## After

- The link opens the chat read-only, on web and phone. In place of the message box it shows Deleted, "Files kept until 30 Dec, 20:19" and Restore.
- When the files are gone, it says "Files deleted. Pushed work is on the branch." Restore still works.
- Eva now records when it deletes the container (`archive.sandboxDeletedAt`). A chat without a date and without that record shows no line about files: it never got a container, or was deleted before this change.
- A deleted chat in a project shows the same bar.
- The server refuses to start the container of a deleted chat. Before, only the buttons were hidden.
- A thread in a deleted chat shows its posts without the reply box, and the server refuses a reply. Before, the reply was stored, but Eva never answered it.

## Decisions

- No screen lists deleted chats.
- `sessions.get` and `sessions.getByNumId` now return a deleted session with `deletedAt`, as `getWork` did already, so there is one rule. Lists still leave it out.
- In a deleted project the bar does not show: restoring one chat there would not make it writable.
