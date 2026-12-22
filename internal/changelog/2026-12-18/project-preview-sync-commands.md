# Project preview: `sync` commands instead of re-running startup commands

- A project preview sync no longer re-runs the app's startup commands. They can reset the preview database (carepulse-ts runs `pnpm seed:sql`).
- New optional per-app `sync` list in `.eva/config.json`, read from the branch. When a sync moves the commit (running preview or wake), Eva relaunches background commands, then runs `sync` in order. The first failure fails the sync with its output. Without `sync`, the preview gets pull, install and relaunch only.
- A project preview runs its startup commands once: on resume it skips them even when they changed (`StartupRerun` "never"), because the startup marker would otherwise re-run a destructive seed.
- The eva-setup skill fills in `sync` and requires commands that are safe to re-run and never drop or reset data.
