# Sending a message stops reading history once the answer is known

## Before

- Each send read up to 400 whole message rows (2 MiB), twice, to see if the AI provider had changed.
- The coordinator's task table read 20 replies per session to show one.

## After

- The history read stops at the previous turn. In a normal chat that is 4 to 8 rows.
- After a real provider change it goes back to the new provider's last reply, for the context block.
- The task table stops at the newest reply with text.

## Decisions

- The old 400-row and 2 MiB bounds stay for chats where no recent row settles the answer.
- The two reads per send stay separate: rows are added between them, and each is now small.
