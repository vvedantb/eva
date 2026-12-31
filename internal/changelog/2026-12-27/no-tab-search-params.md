# Tabs and sections are no longer query params

`vvedantb/no-tab-search-param` now passes.

- Web: Stats views are `/stats`, `/stats/usage` and `/stats/runs`; the UI gallery section is `/dev/ui-gallery/<section>`; the design panel's desktop/mobile toggle is local state.
- Mobile: tab sections live in `lastTabSection` only.
- Mobile: project, chat, automation and review tabs are path segments (`/chat/<target>/<tab>`), built by `src/ui/screenTabs.ts`.
