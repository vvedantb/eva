# A deleted chat gives its sandbox back

- Since #2215, deleting a chat did not stop its sandbox or schedule its removal: the delete marked the row first, and the step that retires the sandbox skips deleted rows. On a person's own computer, the container and its disk space stayed for ever.
- `retireSession` in `_sessions/ownedSession.ts` now retires a session by its id, deleted or not. Its sandbox stops at once and goes after 48 hours, as for an archived chat.
- The weekly sweep also takes deleted chats that were never archived, so the ones deleted since #2215 go too. Messages that wait in a deleted chat stay there and no longer wake it.
- A deleted chat keeps its status and its personal flag, so Restore brings it back as it was.
