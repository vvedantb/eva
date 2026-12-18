import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import {
  pagedReader,
  READ_PAGE_SIZE,
  readAllPages,
} from "../_shared/readLimits";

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
