import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { syncLastReplyFailure } from "../_agentTasks/taskRunStatus";
import { OPEN_TASK_STATUSES } from "../_validators/enums";

const BATCH = 8;

export const backfillTaskFailures = internalMutation({
  args: {},
  returns: v.number(),
  handler: async ctx => {
    const groups = await Promise.all(OPEN_TASK_STATUSES.map(status =>
      ctx.db.query("sessions")
        .withIndex("by_open_task_failure", q =>
          q.eq("projectId", undefined).eq("deletedAt", undefined).eq("workStatus", status)
            .eq("lastReplyFailedRun", undefined),
        )
        .take(BATCH),
    ));
    const sessions = groups.flat().slice(0, BATCH);
    for (const session of sessions) await syncLastReplyFailure(ctx, session);
    if (sessions.length === BATCH) {
      await ctx.scheduler.runAfter(250, internal.migrations.backfillTaskFailures, {});
    }
    return sessions.length;
  },
});
