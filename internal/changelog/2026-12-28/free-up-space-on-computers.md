# Free up space on a computer

## Before

- A computer kept the files of a deleted or done chat for 48 hours. Nobody could delete them earlier.
- When the computer's Docker refused to delete a chat's files, they stayed there for good.

## After

- The menu of a computer on the Computers page, on web and phone, has Free up space. It lists the deleted and done chats that still have files there.
- After a confirmation, the computer deletes those files at once. An offline computer does it within an hour after it is back.
- A chat that is only closed is not in the list and keeps its files.
- When a delete on a computer fails, Eva tries it again each hour until the files are gone.

## Decisions

- The page sends the chats that the person saw. Eva checks each again, so a chat that was opened again in the meantime keeps its files.
- An agent cannot do this, because the deletion has no undo.
