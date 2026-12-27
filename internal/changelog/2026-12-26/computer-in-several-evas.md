# One computer, several Evas

## Before

- A computer could be linked to one Eva only. The command of a second Eva stopped with "already in Eva".

## After

- Run the command of each Eva on the computer. Each one shows it as its own computer, with its own chats.
- Remove in one Eva deletes only that Eva's chats and files. The last removal undoes the whole set-up.
- A second Eva is ready faster, because it uses the chat image that is already there.
- A set-up command does not interrupt chats that run.
- A computer that was linked before this change updates itself. Its command does not have to run again.

## Decisions

- Each Eva has its own connector container, named after its address (`eva-link-<address>`). One Eva still accepts one link per computer.
- A connector that ends asks Docker if another connector is left, old or new. Only the last one writes the `/eva/removed` mark, so the installed Windows and Linux parts did not change.
- Each connector has its own name for the shared chat image, so that no Eva deletes the image of another.
- The chats of all Evas share the computer's memory and processor. Eva does not divide them.
