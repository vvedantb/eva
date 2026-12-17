# A session added to a project leaves every Sessions sidebar

## Before
- A session that links more repos also lists in those repos' Sessions sidebars. That linked path did not check the session's owner.
- So after "Add to project", the session left its own repo's sidebar but still showed under each linked repo. Project task sessions with linked repos showed there too.

## After
- One rule, `filterListedSessions`, decides which sessions list: standalone sessions and quick tasks' sessions only. The repo's own sessions and its linked sessions both use it, on web and phone.

## Research
- On prod, the move for the reported session had worked: its owner is a project task, the task is in the project, and it is not archived. It links one more repo, and the global sidebar lists every repo.

## Decisions
- No data repair: the data is correct, only the list filter was wrong.
