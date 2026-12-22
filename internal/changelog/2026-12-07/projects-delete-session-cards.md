# Projects: Archive becomes Delete; deleting a session's card deletes the session

- For a project, archive always meant delete. Web and phone now say Delete (menu, bulk bar "Delete All", confirm, toast), with a trash icon. Undo in the toast restores it.
- A deleted project opened by link shows "Deleted" and stays read-only. Unarchive is gone from the project menu (web and phone) and the phone project page.
- The "Finished" projects group (web sidebar, phone Projects list) is gone: it listed deleted projects. Done and Cancelled for projects are parked.
- A task deleted inside a project reads "Deleted" in its row and PR summary.
- Deleting a developer session's card on the Board deletes the session too: it is retired (sandbox stopped, deleted after the grace) and leaves every list. The card keeps its status, so Undo brings both back as they were.
- Removed unused `ARCHIVE_LABEL`, `UNARCHIVE_LABEL` and the Active/Archived list-mode constants from `@eva/shared`.
- No migration.
