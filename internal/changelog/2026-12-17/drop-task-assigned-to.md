# Remove the dead task reviewer field

- The `clearTaskAssignedTo` migration ran on prod on 17 December 2026 and cleared 2,027 tasks.
- `agentTasks.assignedTo` is gone from the schema, and the migration is deleted.
- The `task_assigned` notification type and the `assignee` task event field stay for old rows.
