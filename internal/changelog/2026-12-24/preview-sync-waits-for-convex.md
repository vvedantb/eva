# The project preview sync waits for Convex and reports a broken config

## Before
- A sync relaunched `convex dev` and ran the repo's `sync` commands at once. A migration or seed could run against the old functions, or fail because the backend was not up.
- A `.eva/config.json` that did not parse counted as "no sync commands", so the preview showed "ready" with old data.
- The coordinator's preview tools said that Eva runs no migration, so coordinators ran them by hand.
- The Convex readiness check of every sandbox used the cached background commands, not the commands on the branch.

## After
- The sync waits until each relaunched Convex command has pushed its functions (`waitForConvexReady`, up to 6 minutes), then runs the `sync` commands. If Convex stops or never gets ready, the sync fails with the last log lines and runs no `sync` command. The wait also ends 8 minutes into the sync, before the 10-minute action limit.
- When the push needs an auth env var that is not set, the sync does not wait: a `sync` command may be what sets it.
- A config that does not parse fails the sync with the parse error. Startup and background commands still use the cached list.
- The readiness check watches the commands that the launch started, and warns as soon as `convex dev` exits with an error.
- The preview tools, the failure message and the setup skill say that Eva runs `sync` by itself and that nothing may reset preview data.
