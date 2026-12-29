import { v, type Infer } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { startTaskRunTurn } from "./taskRunTurn";
import { hasActiveTaskRun } from "./taskRunStatus";
import { runModeValidator } from "../validators";
import {
  assertTaskNotArchived,
  authMutation,
  getTaskWithAccess,
} from "../functions";
import {
  cancelTaskRunSchedule,
  scheduleTaskRun,
  taskScheduledAt,
} from "./runState";
import { refuseControlChat } from "../_auth/computerControl";
import { cancelScheduledProjectTask } from "../_projects/scheduledTasks";
import { loadWorkSession, type WorkSession } from "../_sessions/record";

/** Loads a work session for an edit by the user: access, then not deleted. */
export async function editableWork(
  ctx: MutationCtx & { userId: Id<"users"> },
  sessionId: Id<"sessions">,
): Promise<WorkSession> {
  await getTaskWithAccess(ctx.db, sessionId, ctx.userId);
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session) throw new Error("Session not found");
  await assertTaskNotArchived(ctx.db, session);
  return session;
}

/** Runs a work session: cancels its schedule and starts a run in its main chat. */
export async function startTaskExecution(
  ctx: MutationCtx & { userId: Id<"users"> },
  sessionId: Id<"sessions">,
  options: { mode?: Infer<typeof runModeValidator> } = {},
) {
  const session = await editableWork(ctx, sessionId);
  if (session.workStatus === "draft") {
    throw new Error("Cannot execute a draft task");
  }
  await cancelTaskRunSchedule(ctx, sessionId);
  await startTaskRunTurn(ctx, session, {
    mode: options.mode,
    userId: ctx.userId,
  });
}

export const startExecution = authMutation({
  args: {
    id: v.id("sessions"),
    mode: v.optional(runModeValidator),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await startTaskExecution(ctx, args.id, { mode: args.mode });
    return null;
  },
});

/**
 * What a new task's form asks for: file it ("Save for later"), start it now,
 * or schedule its first run.
 */
export const taskSubmissionValidator = v.union(
  v.object({ kind: v.literal("save") }),
  v.object({ kind: v.literal("run") }),
  v.object({ kind: v.literal("schedule"), at: v.number() }),
);

export type TaskSubmission = Infer<typeof taskSubmissionValidator>;

export async function scheduleTaskExecution(
  ctx: MutationCtx & { userId: Id<"users"> },
  sessionId: Id<"sessions">,
  scheduledAt: number,
) {
  const session = await editableWork(ctx, sessionId);
  refuseControlChat(session);
  if (session.workStatus !== "todo") {
    throw new Error("Only todo tasks can be scheduled");
  }
  if (await hasActiveTaskRun(ctx.db, session)) {
    throw new Error("Task already has an active execution");
  }
  if (scheduledAt <= Date.now()) {
    throw new Error("Scheduled time must be in the future");
  }

  const result = await scheduleTaskRun(ctx, sessionId, "schedule", scheduledAt);
  if (!result.ok) throw new Error(result.reason);
}

export const scheduleExecution = authMutation({
  args: {
    id: v.id("sessions"),
    scheduledAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await scheduleTaskExecution(ctx, args.id, args.scheduledAt);
    return null;
  },
});

export const cancelScheduledExecution = authMutation({
  args: { id: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getTaskWithAccess(ctx.db, args.id, ctx.userId);
    const session = await loadWorkSession(ctx.db, args.id);
    if (!session) throw new Error("Session not found");
    const result =
      session.projectId !== undefined
        ? await cancelScheduledProjectTask(ctx, session)
        : await cancelTaskRunSchedule(ctx, args.id);
    if (!result.ok) throw new Error(result.reason);
    await ctx.db.patch(args.id, { updatedAt: Date.now() });
    return null;
  },
});

/**
 * Reschedules a session's run to a new time. A project session must already
 * be scheduled: its schedule sits in a batch of its own (`createCoordinatorTasks`).
 */
export const updateScheduledExecution = authMutation({
  args: {
    id: v.id("sessions"),
    scheduledAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await editableWork(ctx, args.id);
    refuseControlChat(session);
    if (session.projectId !== undefined && taskScheduledAt(session) === undefined) {
      throw new Error(
        "Only a scheduled project task can be moved. Ask the coordinator to create a task with a start time.",
      );
    }
    if (args.scheduledAt <= Date.now()) {
      throw new Error("Scheduled time must be in the future");
    }

    const result = await scheduleTaskRun(ctx, args.id, "schedule", args.scheduledAt);
    if (!result.ok) throw new Error(result.reason);
    return null;
  },
});
