# Projects list: Sort apps and Sort projects

- The web Projects sidebar options menu has "Sort apps" (shown when grouped by app) and "Sort projects", above "Group by", like the Sessions and Automations menus.
- Sort apps: App order (default, the rail's order), Recently updated (latest project change in the app) or Recently created.
- Sort projects: Recently updated (default), Recently created or Name. The order applies inside app groups and stage groups.
- Each device saves its choice (web localStorage, phone storage).
- The phone Projects options sheet has the same two sorts. They replace its old Date Created / Title / Priority sort with direction, which was not saved, so the phone and web lists match.
- The sort logic lives in `@eva/shared` (`sortProjectsForList`, `sortProjectAppsForList`), so web and phone order projects the same way.
