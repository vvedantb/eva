# Follow a teammate lands on their tab, not just their page

- Presence stored only the pathname, so query state (nuqs tabs, panels, filters) was lost. The follower could see a different tab than the teammate.
- `PresenceInner` now sends `pathname + searchStr`, debounced 400 ms so search-as-you-type params do not write per keystroke.
- `FollowOverlay` navigates with `href` (TanStack `to` does not parse a query string) and compares against `pathname + search`.
- `describeLocation` drops the query before it builds the Team Activity label.
