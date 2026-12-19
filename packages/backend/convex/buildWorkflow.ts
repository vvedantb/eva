import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { loadWorkSessionForWrite, type WorkSession } from "./_sessions/record";
import { normalizeIdOrThrow } from "./functions";
import {
  mergeHandedTask,
  retryFailedTask,
  scheduleReadyProjectTasks,
  startHandedTask,
} from "./_projects/scheduler";
import { setWorkChatModel } from "./_agentTasks/taskChatSeed";

/**
 * Starts the project's ready child tasks: approved `todo` tasks, not halted
 * and with no run pending; an Opus task waits while the project's Opus cap
 * is reached (`tasksToStart`). Idempotent.
 */
export const scheduleReadyTasks = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await scheduleReadyProjectTasks(ctx, args.projectId);
    return null;
  },
});

async function coordinatorProjectSession(
  ctx: MutationCtx,
  projectId: string,
  sessionId: Id<"sessions">,
): Promise<WorkSession> {
  const session = await loadWorkSessionForWrite(ctx, sessionId);
  if (!session || String(session.projectId) !== projectId) {
    throw new Error("That task is not part of this project.");
  }
  return session;
}

/**
 * The coordinator restarts a failed project session, once (`retryFailedTask`),
 * with a note on what went wrong that the retried run's prompt carries.
 * Internal: the coordinator's `retry_session` tool calls it; a person restarts
 * a session with `sessions.startExecution`, which does not use the count.
 */
export const retryFailedTaskAsCoordinator = internalMutation({
  args: {
    projectId: v.string(),
    sessionId: v.string(),
    note: v.string(),
    model: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sessionId = normalizeIdOrThrow(ctx.db, "sessions", args.sessionId, "Session");
    const session = await coordinatorProjectSession(ctx, args.projectId, sessionId);
    if (args.model !== undefined) {
      await setWorkChatModel(ctx, { kind: "work", session }, args.model);
    }
    await retryFailedTask(ctx, sessionId, args.note);
    return null;
  },
});

/**
 * The coordinator's `start_session`: starts a handed session (`startHandedTask`).
 * A picked `model` goes on the session's chat first, so its run starts on it.
 */
export const startTaskAsCoordinator = internalMutation({
  args: {
    projectId: v.string(),
    sessionId: v.string(),
    model: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const sessionId = normalizeIdOrThrow(ctx.db, "sessions", args.sessionId, "Session");
    if (args.model !== undefined) {
      const session = await coordinatorProjectSession(ctx, args.projectId, sessionId);
      await setWorkChatModel(ctx, { kind: "work", session }, args.model);
    }
    await startHandedTask(
      ctx,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      sessionId,
    );
    return null;
  },
});

/**
 * The coordinator's `merge_session_into`: closes a handed session as added
 * to an open one (`mergeHandedTask`). Returns the target's session number.
 */
export const mergeTaskIntoAsCoordinator = internalMutation({
  args: { projectId: v.string(), sessionId: v.string(), intoSessionId: v.string() },
  returns: v.object({ intoNumId: v.optional(v.number()) }),
  handler: async (ctx, args) => {
    const into = await mergeHandedTask(
      ctx,
      normalizeIdOrThrow(ctx.db, "projects", args.projectId, "Project"),
      normalizeIdOrThrow(ctx.db, "sessions", args.sessionId, "Session"),
      normalizeIdOrThrow(ctx.db, "sessions", args.intoSessionId, "Session"),
    );
    return { intoNumId: into.numId };
  },
});
