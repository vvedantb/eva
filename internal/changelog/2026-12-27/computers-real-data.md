# Own computers load the same data as the cloud

## Before

- A computer prepared an app with made-up sample data (`snapshot.computerSeed`). The app's `seed` commands ran only in the cloud.

## After

- A computer runs the same `build` and `seed` commands as the cloud, with the same seed-only variables. New chats there start with the same data as cloud chats.
- `snapshot.computerSeed`, `sampleData.ts` and the `--sample` mode of `sync-to-local.mjs` are gone. A config file that still has `computerSeed` shows an error and keeps its last good commands.
- Each computer prepares its apps again by itself, because the commands changed.

## Decisions

- No switch per app or per computer: a computer behaves as the cloud does. This replaces the decision in `computer-snapshots.md` to keep real data off computers.
- The owner of a computer can read the data and the seed-only variables on it. Eva still hides those variables in its own pages.
- A seed command that fails on a computer (for example one that needs Docker) leaves the data out and shows a warning. In the cloud it still fails the build.
- A daily job clears the old field `githubRepos.computerCommands`. Remove the field after that.
