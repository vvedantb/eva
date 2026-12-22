import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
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
  loadWorkSession,
  type WorkSession,
} from "../_sessions/record";
import {
  cancelTaskRunSchedule,
  taskScheduledAt,
  type TaskRunTransition,
} from "../_agentTasks/runState";
import { scheduledRunBlocker } from "../_agentTasks/taskRunStatus";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { closeTaskReports } from "./reports";
import { requestCoordinatorWake } from "./coordinatorWake";
import { listProjectTasks, startProjectTask, taskLabel } from "./scheduler";

export async function cancelScheduledProjectTask(
  ctx: MutationCtx,
  session: WorkSession,
): Promise<TaskRunTransition> {
  const result = await cancelTaskRunSchedule(ctx, session._id);
  if (!result.ok || session.workStatus !== "todo") return result;
  await ctx.db.patch(session._id, { workStatus: "cancelled", updatedAt: Date.now() });
  await syncOwnedSessionWithTaskStatus(ctx, session, session.workStatus, "cancelled");
  await reconcileTaskCloseTimes(ctx, session._id);
  await closeTaskReports(ctx, session._id);
  return result;
}

export async function cancelProjectSchedules(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  for (const session of await listProjectTasks(ctx.db, projectId)) {
    if (taskScheduledAt(session) !== undefined) {
      await cancelScheduledProjectTask(ctx, session);
    }
  }
}

export async function startScheduledProjectTask(
  ctx: MutationCtx,
  session: WorkSession,
  projectId: Id<"projects">,
  scheduledAt: number,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (
    !project ||
    isEntityArchived(project) ||
    project.completedAt !== undefined ||
    session.deletedAt !== undefined
  ) {
    return;
  }
  const blocker =
    (await scheduledRunBlocker(ctx.db, session)) ??
    ((await startProjectTask(ctx, session)) ? null : "Its run failed to start.");
  await requestCoordinatorWake(ctx, {
    projectId,
    reason: "scheduled_start",
    key: `scheduled_start:${session._id}:${scheduledAt}`,
    text:
      blocker === null
        ? `Scheduled task ${taskLabel(session)} started.`
        : `Scheduled task ${taskLabel(session)} did not start. ${blocker}`,
  });
}

const scheduledProjectTaskValidator = v.object({
  sessionId: v.id("sessions"),
  numId: v.optional(v.number()),
  title: v.string(),
  scheduledAt: v.number(),
});

export const listScheduledTasks = authQuery({
  args: { projectId: v.id("projects") },
  returns: v.array(scheduledProjectTaskValidator),
  handler: async (ctx, args) => {
    await getProjectWithAccess(ctx.db, args.projectId, ctx.userId);
    const sessions = await listProjectTasks(ctx.db, args.projectId);
    const rows = [];
    for (const session of sessions) {
      const scheduledAt = taskScheduledAt(session);
      if (scheduledAt === undefined) continue;
      if (!(await hasTaskAccess(ctx.db, session, ctx.userId))) continue;
      rows.push({
        sessionId: session._id,
        numId: session.numId,
        title: session.title,
        scheduledAt,
      });
    }
    return rows.sort((a, b) => a.scheduledAt - b.scheduledAt);
  },
});

export const cancelScheduledTask = authMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(ctx.db, args.sessionId);
    if (!session || session.projectId === undefined) {
      throw new Error("Project task not found");
    }
    const project = await getProjectWithAccess(
      ctx.db,
      session.projectId,
      ctx.userId,
    );
    assertProjectNotArchived(project);
    if (!(await hasTaskAccess(ctx.db, session, ctx.userId))) {
      throw new Error("Project task not found");
    }
    const result = await cancelScheduledProjectTask(ctx, session);
    if (!result.ok) throw new Error(result.reason);
    return null;
  },
});
