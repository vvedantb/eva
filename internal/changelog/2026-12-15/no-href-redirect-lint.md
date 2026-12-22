# Route redirects: no `href`, so hover preloads cannot loop

- Root cause of the 15 Dec freeze: #1952's Quick Tasks loader threw `redirect({ href })`. On a hover preload (`defaultPreload: "intent"`), TanStack `preloadRoute` follows a redirect with `buildLocation`, which ignores `href`. The redirect resolved back to the same `/quick-tasks/N`, so the loader ran again and recursed without end (200 levels in 21 ms in a local repro). 25a459c51 removed that loader.
- The same bug was still on main in two project routes: old `/projects/P/sandbox/…` links (201 preload calls in a repro) and old `?tasks=` links. Both now redirect with `to` and `search`, and keep the other query params.
- New lint rule `eva/no-href-redirect` (`scripts/oxlint/eva-plugin.mjs`) fails on any TanStack `redirect()` that passes `href`. It fails on 25a459c51^ and on the two project routes before this change.
- Cleanup after 25a459c51: stale comments about the removed loader, and `quickTaskSandboxTab` is file-private again.
