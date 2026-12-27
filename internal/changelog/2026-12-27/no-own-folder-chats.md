# Chats no longer work in your own folder

## Before

- A chat on a person's own computer could work in one of their folders ("My folder"), or in a fresh copy.
- Eva then had to leave Git, set-up commands and pictures alone in many places, so that she did not change the person's work.

## After

- Each chat on a computer works on a fresh copy in its own container. The folder chip and the folder in Properties are gone, on web and phone.
- To give a chat work that is only on the computer, push a branch and choose it as the base branch.

## Decisions

- An old chat in a folder is not turned into a normal chat, because Eva would then switch branches and push in the person's folder. `placeOf` in `computerProvider.ts` reports its container as gone. The next message makes a fresh copy, and the folder stays as it is. The connector removes such containers when it starts (`removeChatsInFolders`), because an agent that still runs in one would take new work there.
- `sessions.ownFolder` and `computers.folders` stay optional in the schema until `dataMigrations:dropOwnFolders` has run on every Eva. A daily cron runs it. Then remove the two fields, the migration, the cron and `removeChatsInFolders`.
- Two other changes of the same pull request stay: a chat on a computer needs no cloud key, and a failed start shows the real reason.
