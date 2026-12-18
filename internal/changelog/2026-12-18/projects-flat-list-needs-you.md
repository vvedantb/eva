# Projects list: one flat list with Needs you on top (web and phone)

## Before

- The Projects list grouped rows by app by default. The other option grouped them by stage (To Do, In Progress).

## After

- New default "Group by: None": all listed projects across apps in one list, in the "Sort projects" order. Each row starts with its app logo, or its status mark.
- A "Needs you" section sits on top only while a project's coordinator waits for an answer.
- "App" and "Stage" stay as options. "Sort apps" still shows only for App.
- Shared rule: `splitNeedsYou` in `@eva/shared` splits both the Sessions and the Projects flat lists.

## Decisions

- Kept "Stage", unlike the removed Sessions "Status": To Do and In Progress are real project states.
- New storage keys (`eva:projects-group-by:v2` on web, `projectsGroupByV2` on the phone) move every device to the None default once.
