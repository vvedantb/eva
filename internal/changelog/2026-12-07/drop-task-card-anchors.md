# Drop the task card anchors from the schema

- The `projectChatTaskLinks` table and `projectTaskBatches.messageId` left the schema. Both stored the coordinator chat task cards, which vvedantb/eva#1798 removed.
- Both migrations ran on prod first: `dataMigrations:drainProjectChatTaskLinks` (`schema-narrowing-ok: drainProjectChatTaskLinks`) and `dataMigrations:clearTaskBatchMessageIds` (`schema-narrowing-ok: clearTaskBatchMessageIds`). The migration functions are deleted, per docs/eva-convex.md.
