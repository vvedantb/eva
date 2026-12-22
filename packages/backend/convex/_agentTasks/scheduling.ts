import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import { scheduledRunBlocker } from "../_agentTasks/taskRunStatus";
import { fireTaskRunSchedule, taskScheduledAt } from "../_agentTasks/runState";
import { startScheduledProjectTask } from "../_projects/scheduledTasks";
import { createNotification } from "../notifications";
import { loadWorkSession } from "../_sessions/record";

/** Fires a work session's scheduled run. */
export const executeScheduledTask = internalMutation({
  args: {
    sessionId: v.id("sessions"),
    scheduledAt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { sessionId } = args;
    const session = await loadWorkSession(ctx.db, sessionId);
    if (!session) return null;
    const at = taskScheduledAt(session);

    const fired = await fireTaskRunSchedule(ctx, sessionId, args.scheduledAt);
    if (!fired.ok || at === undefined) return null;
    const current = await loadWorkSession(ctx.db, sessionId);
    if (!current) return null;

    if (current.projectId !== undefined) {
      await startScheduledProjectTask(ctx, current, current.projectId, at);
      return null;
    }
    const userId = current.createdBy ?? current.userId;
    const blocker = await scheduledRunBlocker(ctx.db, current);
    if (blocker !== null) {
      await createNotification(ctx, {
        userId,
        title: `Scheduled run skipped: ${current.title}`,
        message: blocker,
        repoId: current.repoId,
        sessionId,
      });
      return null;
    }
    await startTaskRunTurn(ctx, current, { userId });
    return null;
  },
});
