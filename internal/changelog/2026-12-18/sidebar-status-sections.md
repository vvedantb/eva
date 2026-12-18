# Sessions and Projects lists: status sections (Needs you, Working, Awake, Asleep)

## Before

- Sessions showed one flat list with "Needs you" on top (from earlier today). Projects grouped by app by default.

## After

- New default "Group by: Status" for both lists, on web and phone. Rows from all apps sit in four sections, each shown only when it has rows:
  - Needs you: Eva waits for an answer (a question).
  - Working: Eva runs a turn.
  - Awake: the sandbox is on or waking up.
  - Asleep: the sandbox is off, going to sleep, or failed to wake (with its red dot).
- Each row starts with its app logo, or the question or working mark. Rows sort by the list's sort order.
- With Simple view's sandbox controls part on, Awake and Asleep merge into one unlabelled section.
- Other options: Sessions "App"; Projects "App" and "Stage".
- Shared rule: `listSection`, `sectionRows`, `sessionListSection` in `packages/shared/src/listSections.ts`, `sessionListSections` in `sessionList.ts`, `projectListSection` in `projectView.ts`.

## Decisions

- "Awake" and "Asleep" reuse the sandbox dot's words, not "Active" and "Idle".
- A failed wake goes in Asleep, not Needs you: Needs you means only that Eva asked a question (`isAwaitingAnswer`), the same flag as the question mark and badges.
- No "In review" section: the PR icon on the row shows it.
- Kept Projects "Stage": To Do and In Progress are real project states.
- New project storage keys (`eva:projects-group-by:v2` on web, `projectsGroupByV2` on the phone) move every device to the Status default once. On Sessions, the old saved "none" value falls back to Status.
