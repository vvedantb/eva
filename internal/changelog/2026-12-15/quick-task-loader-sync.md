# Quick Tasks loader no longer waits on a network read

- The Quick Tasks route loader is sync again. #1952 made it await a Convex read (over a new HTTP client with a Clerk token on a cold link) before any `/quick-tasks/...` address could draw.
- That read also ran on every hover preload of a task card (`defaultPreload: "intent"`) and on every navigation inside Quick Tasks. The page froze after this change.
- Removed: `redirectToQuickTaskSession`, `queryBeforeDraw`, `convexHttpClient`, the router `getConvexToken` context and `readQuickTaskView`.
- Kept: the in-page redirect (`useQuickTaskSessionHref`) and the `sessionPageByNumId` query, so old quick-task links still open their session.
