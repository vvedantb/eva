# Projects list: "Recently updated" follows chat activity

- Sort projects → Recently updated now moves a project to the top when a person sends a message in its chat or its coordinator turn ends, on web and phone.
- Sort apps → Recently updated ranks each app by the same project activity.
- Before, both sorts read only the project's edit time, which chat messages and turns do not change.
- One shared activity time (`projectActivityAt` in `@eva/shared`) takes the latest of the edit time, the last person message and the last finished turn.
- No backend change and no backfill: the project list already returns these fields and updates live.
