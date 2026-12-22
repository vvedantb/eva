# Sessions list: one flat list with Needs you on top (web and phone)

## Before

- The Sessions list grouped rows by app by default. The other option grouped by status: Needs you, Working, In review and Idle, with empty groups kept.

## After

- New default "Group by: None". All open sessions across apps are in one list, sorted by the "Sort threads" order. Each row starts with its app logo, or the question or working mark.
- A "Needs you" section sits on top only while a session waits for an answer.
- Sessions stay in the list until someone marks them done. A merged or closed PR does not hide them. All rows show; there is no "Show more".
- "Group by: App" stays as an option. "Sort projects" and "Visible threads" show only in that mode.
- Shared rule: `flatSessionRows` in `@eva/shared`, used by the web sidebar and the phone Sessions tab.

## Decisions

- Removed the Status grouping. "Idle" said nothing useful, and Working and In review already show as row marks and PR icons.
- Renamed the saved setting `grouping` to `groupBy`, so every device moves to the new default. Other saved options stay.
