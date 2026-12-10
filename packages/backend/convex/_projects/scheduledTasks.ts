import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  assertProjectNotArchived,
  authMutation,
  authQuery,
  getProjectWithAccess,
  hasTaskAccess,
} from "../functions";
import { isEntityArchived } from "../numId";
import {
  cancelTaskRunSchedule,
  taskScheduledAt,
  type TaskRunTransition,
} from "../_agentTasks/runState";
import { hasActiveTaskRun } from "../_agentTasks/taskRunStatus";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { closeTaskReports } from "./reports";
import { requestCoordinatorWake } from "./coordinatorWake";
import { listProjectTasks, startProjectTask, taskLabel } from "./scheduler";

/**
 * Scheduled project tasks: a coordinator task created with `startAt`. It is
 * approved like any coordinator task, but its schedule (`agentTasks.run`)
 * keeps the project scheduler off it (`ProjectTaskFacts.scheduled`) until
 * `executeScheduledTask` fires. Each sits in its own batch, so a task that
 * waits for days never holds back another batch's "batch done" wake.
 */

/**
 * Cancels a project task's schedule and the task with it: a project task
 * without a schedule is started by the scheduler, so "cancel" cannot leave
 * it in To do.
 */
export async function cancelScheduledProjectTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<TaskRunTransition> {
  const result = await cancelTaskRunSchedule(ctx, task._id);
  if (!result.ok || task.status !== "todo") return result;
  await ctx.db.patch(task._id, { status: "cancelled", updatedAt: Date.now() });
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, "cancelled");
  await reconcileTaskCloseTimes(ctx, task._id);
  await closeTaskReports(ctx, task._id);
  return result;
}

/** Mark as Done and Delete: every pending schedule of the project ends. */
export async function cancelProjectSchedules(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  for (const task of await listProjectTasks(ctx.db, projectId)) {
    if (taskScheduledAt(task) !== undefined) {
      await cancelScheduledProjectTask(ctx, task);
    }
  }
}

/**
 * A project task's schedule fired (its `run` is already consumed): starts it
 * as the project scheduler does (`startProjectTask`, same model and account)
 * and wakes the coordinator once. Skipped for a Done or deleted project. A
 * task that does not start stays approved in To do, so the scheduler starts
 * it on its next pass.
 */
export async function startScheduledProjectTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  projectId: Id<"projects">,
  scheduledAt: number,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (
    !project ||
    isEntityArchived(project) ||
    project.completedAt !== undefined ||
    isEntityArchived(task) ||
    task.status !== "todo"
  ) {
    return;
  }
  if (await hasActiveTaskRun(ctx.db, task)) return;
  if (!(await startProjectTask(ctx, task))) return;
  await requestCoordinatorWake(ctx, {
    projectId,
    reason: "scheduled_start",
    key: `scheduled_start:${task._id}:${scheduledAt}`,
    text: `Scheduled task ${taskLabel(task)} started.`,
  });
}

/** One pending scheduled task, for the project's Tasks panel. */
const scheduledProjectTaskValidator = v.object({
  taskId: v.id("agentTasks"),
  taskNumber: v.optional(v.number()),
  title: v.string(),
  scheduledAt: v.number(),
});

/** The project's tasks that wait for a schedule, soonest first. */
export const listScheduledTasks = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(scheduledProjectTaskValidator),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const tasks = await listProjectTasks(ctx.db, args.projectId);
    const rows = [];
    for (const task of tasks) {
      const scheduledAt = taskScheduledAt(task);
      if (scheduledAt === undefined) continue;
      if (!(await hasTaskAccess(ctx.db, task, ctx.userId))) continue;
      rows.push({
        taskId: task._id,
        taskNumber: task.taskNumber,
        title: task.title,
        scheduledAt,
      });
    }
    return rows.sort((a, b) => a.scheduledAt - b.scheduledAt);
  },
});

/** Cancels a scheduled project task (`cancelScheduledProjectTask`). */
export const cancelScheduledTask = authMutation({
  args: { taskId: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task || task.projectId === undefined) {
      throw new Error("Project task not found");
    }
    const project = await getProjectWithAccess(
      ctx.db,
      task.projectId,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    if (!(await hasTaskAccess(ctx.db, task, ctx.userId))) {
      throw new Error("Project task not found");
    }
    const result = await cancelScheduledProjectTask(ctx, task);
    if (!result.ok) throw new Error(result.reason);
    return null;
  },
});
