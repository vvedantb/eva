import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import { hasActiveTaskRun } from "../_agentTasks/taskRunStatus";
import { fireTaskRunSchedule, taskScheduledAt } from "../_agentTasks/runState";
import { startScheduledProjectTask } from "../_projects/scheduledTasks";
import { loadWorkSession, sessionIdOfTask } from "../_sessions/record";

/**
 * Fires a work session's scheduled run. `taskId` is old shape until
 * tasksIntoSessions runs: a job scheduled before B14 still names its task.
 */
export const executeScheduledTask = internalMutation({
  args: {
    sessionId: v.optional(v.id("sessions")),
    taskId: v.optional(v.id("agentTasks")),
    scheduledAt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sessionId =
      args.sessionId ??
      (args.taskId === undefined ? undefined : await sessionIdOfTask(ctx.db, args.taskId));
    if (sessionId === undefined) return null;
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
    if (current.workStatus !== "todo") return null;
    if (await hasActiveTaskRun(ctx.db, current)) return null;
    await startTaskRunTurn(ctx, current, {
      userId: current.createdBy ?? current.userId,
    });
    return null;
  },
});
