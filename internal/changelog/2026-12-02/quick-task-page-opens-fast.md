# Quick task page opens without waiting on the task list

- New `agentTasks.listQuickTaskNav` returns lean rows for the task page: no description, no session enrichment. The page used `getAllTasks` (about 557 KB at p95) only for prev/next, the task switcher, the document title and tags.
- The search runs on the server (`matchesSearch`), as the rows carry no description. The rule is `quickTaskMatchesSearch` in `@eva/shared`, which `quickTaskMatches` also uses.
- The task page no longer shows a spinner while the list loads. The chrome and the task render at once; prev/next and the switcher fill in when the list arrives.
- The full-page task (`QuickTaskFullPage`) mounts no board queries. Before, it ran the column pages and counts, drafts, projects and users it never showed.
- Hover prefetch warms the task (`getByNumId`) and the lean list, not `getAllTasks`.
- Web drops its optimistic `getAllTasks` patches, as no web page reads it now. The phone still uses `getAllTasks`.

# Quick Tasks board draws at once on a revisit

- Column pages and counts keep their last results in a module store (`lastResultStore` in `@eva/shared`), not in component state. A return after the 60 s query cache expired draws the last rows and counts at once; the live reads then replace them.
- A column whose last page is a stale result does not load more, so a stale cursor never pins live pages.
- The Today timeline uses the same store.
- Web empties every store when the Convex session ends, and the phone on sign-out (`clearLastResults`), as the keys hold query args, not the user.
