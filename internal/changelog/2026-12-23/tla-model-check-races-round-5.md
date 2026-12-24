# Nine more races found with TLA-ts model checking, round 5

- Saving a file and then opening another one no longer puts the first file's text into the second file's viewer. A reload that ends after a save no longer brings the old text back.
- Two merges in a row no longer run a project preview's `sync` commands (migrations, seeds) at the same time. One sync at a time works in the sandbox (`beginPreviewSync`), and a push that replaces a restart still restarts.
- A session, task or project renamed while its PR is created passes the new title to the PR.
- A PR sent for review while Eva still creates it no longer goes back to "draft" in Eva.
- The idle pause decides again when it stops a sandbox. A person who opened the tab, used the sandbox or switched the setting off since the sweep's read keeps it awake.
- `cancel_queued_message` no longer reports a message as cancelled when it had already started.
- Text typed while a stashed prompt loads, or while a stash that fails uploads, is kept.
- Start right after Stop on the Editor and Desktop tabs waits for the stop. Before, the stop could end the server that Start had just accepted.
