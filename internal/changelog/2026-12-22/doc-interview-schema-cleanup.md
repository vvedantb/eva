# Dropped the last doc interview and test generation fields

## Before
- `docs` still declared `interviewHistory`, `requirements`, `testGenStatus` and `testPrUrl`, so that `dropDocInterviewFields` could clear them. It also had `sandboxId`, which nothing wrote.
- The Eva guide still said that Eva can interview you to write a document.

## After
- The migration ran in production, so the five fields, the `by_sandbox` index on `docs` and the migration are gone.
- `listSandboxOwnerRows` and the idle-pause sweep look at sessions and automation runs only.
- The Eva guide no longer mentions the interview.
- Testing Arena still reads `userFlows`.
