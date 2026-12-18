# Project preview re-seeds and migrates after each sync

- `syncProjectPreview` now compares against the last healthy sync (`/tmp/.eva-preview-synced-commit`), not the HEAD it found. A preview that wakes on a newer commit, or follows a superseded or failed sync, still installs, relaunches and re-seeds.
- When the commit moved, it runs the app's startup commands after the background relaunch. They are forced when the new commits touch seed, schema, migration or `.sql` files (`SEED_SCHEMA_OR_MIGRATION_PATH`); otherwise they run only when the commands changed (startup marker). A failure fails the sync with the log tail, like other preview errors.
- The post-sync wait of 30 seconds now runs only when background commands launched.
- `expirePreviewSync` fails a sync still open after 15 minutes, so a dead action never leaves the preview "syncing".
- The eva-setup skill tells repos to put migrations and seeds in startup commands.
