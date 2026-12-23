# Removed Interview Me and Generate Tests from documents

## Before
- A document's Options menu had "Interview Me", "Interview History" and "Generate Tests" / "View Tests PR". Almost nobody used them, and test generation read only the title and the interview output, not the document's text.

## After
- Both are gone from web and phone, with their workflows (`docInterviewWorkflow`, `testGenWorkflow`), prompts and shared parsers.
- `runOneShotAgent` always uses a fresh sandbox and deletes it, because the interview was the only job that reused one.
- Testing Arena is unchanged and still reads `userFlows`.

## Follow-ups
- After the deploy, run `npx convex run dataMigrations:dropDocInterviewFields --prod`. Then remove `interviewHistory`, `requirements`, `testGenStatus` and `testPrUrl` from `docFields`, and the migration.
- `docs.sandboxId`, its `by_sandbox` index and the idle-pause code that reads them have no writer now and can go in the same step.
