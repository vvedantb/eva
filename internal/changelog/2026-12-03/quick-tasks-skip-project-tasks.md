# Quick Tasks board no longer scans project tasks

- The board's status columns read new indexes with `projectId` after `repoId` (`by_repo_project_status_archived_and_updatedAt` / `_createdAt`), and ask for `projectId === undefined`. Before, each column walked every project task in that status and dropped it in memory.
- A busy app's project tasks used up the 2,000-row read cap, so a column came back short or empty. The board then fetched more pages one after another. On 30k project tasks the Done column took 10 round trips and 6 s; now 1 round trip and about 55 ms.
- The task page's prev/next list (`listQuickTaskNav`) and `getAllTasks` read the same index, so they no longer read project tasks either (10,302 to 302 reads on 10k project tasks).
- The old `by_repo_status_archived_and_updatedAt` / `_createdAt` indexes are gone; only these readers used them.
