# Own computers prepare a repo once

## Before

- Each new chat on a computer cloned the repo, installed its packages and started with an empty local database.

## After

- After the first chat of an app, the computer prepares it while no agent works there: repo, packages, local services and sample data. New chats start from that copy.
- Computers shows it under "Prepared repos", with the reason when it failed.
- The computer prepares an app again after a week, or when its build commands change. It deletes a copy that no new chat used for a month.
- `.eva/config.json` has a new list, `snapshot.computerSeed`: commands that make sample data on a computer.

## Decisions

- No real data goes to a computer. The `seed` commands do not run there, because they can copy a live database and need a deploy key that people cannot see. This repo makes up its own people, repos and chats (`sampleData.ts`).
- Names cannot be cleaned out of a real copy: chat text and logs also hold them.
- The build reuses the cloud's seed run (`launchSeedRun`), without the cloud's tools, Docker and secrets. The image is a `docker commit` on the computer.
- `computerSnapshots` holds one state for each app and computer. One job each minute starts the builds that wait and deletes what is left over. Each container and image is recorded before it exists, so a computer that goes away in the middle leaves nothing on its disk.
- A build that loses its computer tries again after 15 minutes, three times at most. A build whose own commands fail rests for a day.
- An app that the owner can no longer open is not built, and its copy goes.
- A snapshot that Docker lost is forgotten, and that chat clones.
