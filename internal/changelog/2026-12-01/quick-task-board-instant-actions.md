# Quick Tasks board: instant status changes, lighter cards

- A drag, a status or assignee change, new labels, Archive and Move show on the board at once again. Their optimistic updates patched `getAllTasks`, which the paged board stopped reading. `patchQuickTaskPages` (`@eva/shared/quickTaskColumns`) now patches every loaded `listQuickTaskPage` page and `countQuickTasks` count of the same view: a new status moves the row to the top of its new column. The web `patchQuickTask` applies one change to both the board and `getAllTasks`, which the task page still reads.
- A card builds its kebab dropdown and its mark tooltips the first time a mouse enters it. Until then the kebab is a plain button that opens the menu on click, so touch and keyboard still work.
- `QuickTaskBreadcrumb` takes only the task fields it reads, so the task page can pass `getAllTasks` rows.
