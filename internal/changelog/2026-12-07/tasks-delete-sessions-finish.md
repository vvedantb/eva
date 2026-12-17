# Tasks: Archive becomes Delete; a finished session's record stays on the Board

- For a quick task, archive always meant delete. Web and phone now say so: the menu item, the bulk bar ("Delete All"), confirm dialogs and toasts read Delete, with a trash icon. Undo in the toast still restores it.
- A deleted task opened by link shows "Deleted" and stays read-only. The Unarchive menu item (web) and the Unarchive button (phone) are gone for tasks. Projects keep Archive and Unarchive.
- For a session, archive means finished. Archiving a developer session sets its record to Done (PR merged) or Cancelled and no longer hides it, so it shows in the Board's Done and Cancelled columns.
- Archiving a quick task's session from the Sessions list now finishes the task (Done or Cancelled) instead of deleting it; Unarchive sets it back to In progress.
- Server errors for edits to a deleted task read "This task is deleted and read-only".

Migration, once after the backend deploy (717 records in prod come back as Done or Cancelled cards):
`npx convex run dataMigrations:run '{fn: "dataMigrations:unhideSessionRecords"}' --prod`
