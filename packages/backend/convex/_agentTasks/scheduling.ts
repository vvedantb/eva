import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { startTaskRunTurn } from "../_agentTasks/taskRunTurn";
import { hasActiveTaskRun } from "../_agentTasks/taskRunStatus";
import { fireTaskRunSchedule, taskScheduledAt } from "../_agentTasks/runState";
import { startScheduledProjectTask } from "../_projects/scheduledTasks";

/**
 * Runs a task whose schedule came: a task-mode turn in its chat. A project
 * task starts as the project scheduler starts it (`startScheduledProjectTask`).
 */
export const executeScheduledTask = internalMutation({
  args: {
    taskId: v.id("agentTasks"),
    scheduledAt: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task) return null;
    const at = taskScheduledAt(task);

    const fired = await fireTaskRunSchedule(ctx, args.taskId, args.scheduledAt);
    if (!fired.ok || at === undefined) return null;

    if (task.projectId !== undefined) {
      await startScheduledProjectTask(ctx, task, task.projectId, at);
      return null;
    }
    if (task.status !== "todo" || !task.repoId || !task.createdBy) return null;
    if (await hasActiveTaskRun(ctx.db, task)) return null;
    await startTaskRunTurn(ctx, task, { userId: task.createdBy });
    return null;
  },
});
