import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

/**
 * Seeds taskSubscribers for tasks that predate the subscribers feature: each
 * task's creator becomes an active subscriber so historical
 * tasks keep notifying the right people. Safe to re-run; skips any (task, user)
 * pair that already has a row. Delete this export once it has run in dev/prod.
 */
export const backfillTaskSubscribers = internalMutation({
  args: {},
  returns: v.object({
    tasksScanned: v.number(),
    subscribersCreated: v.number(),
  }),
  handler: async (ctx) => {
    let subscribersCreated = 0;
    const tasks = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("agentTasks")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const now = Date.now();

    for (const task of tasks) {
      for (const userId of [task.createdBy]) {
        const existing = await ctx.db
          .query("taskSubscribers")
          .withIndex("by_task_and_user", (q) =>
            q.eq("taskId", task._id).eq("userId", userId),
          )
          .first();
        if (existing) continue;
        await ctx.db.insert("taskSubscribers", {
          taskId: task._id,
          userId,
          subscribed: true,
          createdAt: now,
          updatedAt: now,
        });
        subscribersCreated++;
      }
    }

    console.log(
      `[migration] backfillTaskSubscribers: ${tasks.length} tasks, ${subscribersCreated} subscribers created`,
    );
    return { tasksScanned: tasks.length, subscribersCreated };
  },
});
