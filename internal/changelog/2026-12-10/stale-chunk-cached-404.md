# Stale-deploy reload no longer gets stuck on a cached 404

- A chunk that failed to load is fetched again past the browser cache before the page reloads.
- Before, a 404 cached with the year-long `immutable` header failed the reloaded page too and showed "Something went wrong".
- `@vvedantb/ui` 0.94.0.
