# Each snapshot build starts with an empty local database

## Before

- The base image already holds a seeded Convex database, and each snapshot build seeded a second copy over it.
- The seed empties the tables, but the old revisions stay in the file. A sandbox carried a 2.9 GB database and 799 MB of storage files.
- The local backend used 13 GB of the 16 GB in the sandbox.

## After

- `snapshot.build` in `.eva/config.json` deletes the old database and its storage files before the backend starts.
- `config.json` stays, so the port, the admin key and the deployment name do not change.

## Research

- By write date, 1,355 MB of the rows are from 27 November (the base image) and 670 MB are from 21 December (the seed).
- From 11 to 21 December, 20 of 26 snapshot builds for this repo failed. Ten report `convex-backend-oom`, ten were killed with exit code 137.
- The old data is the likely cause of those failures, not a proven one. The next builds will show it.
- A Convex backend with only `config.json` left creates a new database, keeps its key and accepts a push.

## Decisions

- The command is in this repo's config, not in the platform. Another repo can depend on data that its base image holds.
- It runs in `snapshot.build`, because that stage comes before the backend starts. The seed script needs a running backend.
- The seed sets the environment variables again, and the first push works without them (`e5c1f018e`).

## Follow-ups

- Check the first build after the merge: file size, backend memory and whether it passes on the first try. None of these is measured yet.
- The base image itself still holds the old data until it is rebuilt.
