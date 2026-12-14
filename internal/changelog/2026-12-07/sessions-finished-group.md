# Sessions list: no Active/Archived switch; finished work in one Finished group

- Web and phone Sessions list lose the Active/Archived switch. The list shows started work only; To do and Draft items live on the Board.
- A Finished group at the end holds Done and Cancelled work, newest first. It is folded by default and loads 20 at a time ("Show more") from the new paged query `sessions.listFinished`.
- Finished rows show their app. Unarchive restores a row; a quick task goes back to In progress.
- Rename, archive and unarchive now work on quick-task rows in the Sessions list (B1 sent them to a standalone-only check that threw).
- No migration.
