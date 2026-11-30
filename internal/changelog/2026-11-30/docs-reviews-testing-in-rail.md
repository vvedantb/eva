# Documents, Reviews and Testing Arena move to the rail

- The far-left rail shows Documents, Reviews and Testing Arena tiles above Automations when a repo is open. Each tile links to that repo's section, so the drill-down sidebar opens from the route.
- The repo sidebar loses its "Test" group. It now holds Today, Ship and More.
- `RepoRail` gets `repoBasePath` from the same `parseSidebarRepoRoute` result that scopes the panel, so rail and panel point at the same repo. Simple view still hides Reviews.
- `contextSidebarModeForNav` now maps only Settings; the docs, reviews and testing-arena modes still come from the URL in `getInitialContextSidebarMode`.
