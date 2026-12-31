# Tag pickers read the repo's tags once, not live

## Before
- The Properties tab and the phone's new session screen followed `sessions.listTags` live. It reads every quick task in the repo, about 2.3 MB, and ran again on each quick-task write.
- 22-25 Dec: 274 of its 337 uncached runs were live re-runs. They read 403 of 513 MB.

## After
- `useRepoTags` (`@eva/shared/pointInTimeQuery`) reads the tags when the screen mounts and shares the answer for 60 seconds. After that, the next mount or render reads again.
- A task's own tags are still live, so a tag you add shows on that task at once.

## Decisions
- Read on mount, not when the picker opens, so nobody waits longer for the list.
- A tag new to the repo can take a minute to be suggested on other tasks. Typing its name still adds it.
