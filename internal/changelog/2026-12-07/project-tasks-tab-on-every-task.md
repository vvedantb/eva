# Project panel: Tasks tab on every task tab

- On the web, the project panel's Tasks tab now leads the tab row on every task tab: "Tasks", then Preview, Browser and Review when the task has them. Before, a task with a PR or a running sandbox lost the Tasks tab.
- Opening a task still shows its Review tab (else Preview, else Tasks). A task now opens on the `task-review` path (`PROJECT_TASK_OPEN_TAB`), so `tasks` with a task selected means the Tasks list.
- The phone already shows "Tasks" in every project task chat's menu; no phone change.
