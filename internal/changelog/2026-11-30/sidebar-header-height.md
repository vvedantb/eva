# Sidebar content no longer jumps between rail tiles

- The repo panel header was 128px (`h-32`), the height once kept for the team banner, while every other panel header was 56px. Switching between a repo and Home, Sessions, Automations or Settings moved the list about 90px
- Every panel header is now 56px (`pt-3` + `h-11`) and the list starts at the same place on all panels. Removed the `isSourceListHeader` flag, which only chose between the two heights
