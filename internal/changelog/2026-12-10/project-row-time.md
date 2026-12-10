# Project list rows show the last-updated time

- Web sidebar and phone Projects list rows show a trailing "5m" time, like session rows.
- The time is project activity (`projectActivityAt`), so it matches the "Recently updated" sort.
- One trailing-time piece per app (`SidebarRowTime` on web, `RowTime` on phone) now serves session and project rows.
