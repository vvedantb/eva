import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { archivedSessionTaskStatus } from "./sessionTask";
import {
  mirrorOwnerIntoSession,
  retireOwnedSession,
  reviveOwnedSession,
} from "./ownedSession";

/**
 * The quick task a Sessions list row stands for: the task that owns the
 * session and has no project. Null for a standalone session or a project's.
 */
export async function quickTaskOfSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"agentTasks"> | null> {
  if (session.owner.kind !== "task") return null;
  const task = await ctx.db.get(session.owner.taskId);
  return task && task.projectId === undefined ? task : null;
}

/** Renames a quick task from its Sessions list row; its session mirrors it. */
export async function renameQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  title: string,
): Promise<void> {
  await ctx.db.patch(task._id, { title, updatedAt: Date.now() });
  await mirrorOwnerIntoSession(ctx, { kind: "task", task: { ...task, title } });
}

/**
 * Archives a quick task's session from its Sessions list row. For a session,
 * archive means finished, so the task becomes Done (its PR merged) or
 * Cancelled and stays on the Board; a task's own Delete hides it instead.
 */
export async function archiveQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  if (task.status !== "done" && task.status !== "cancelled") {
    await ctx.db.patch(task._id, {
      status: archivedSessionTaskStatus(task.prState),
      updatedAt: Date.now(),
    });
    await reconcileTaskCloseTimes(ctx, task._id);
  }
  await retireOwnedSession(ctx, { kind: "task", taskId: task._id });
}

/**
 * Restores a finished quick task from the Sessions list's Finished group: a
 * Done or Cancelled one goes back to In progress, and its session is live
 * again.
 */
export async function restoreQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  const finished = task.status === "done" || task.status === "cancelled";
  if (finished) {
    await ctx.db.patch(task._id, { status: "in_progress", updatedAt: Date.now() });
  }
  await reconcileTaskCloseTimes(ctx, task._id);
  await reviveOwnedSession(ctx, { kind: "task", taskId: task._id });
}
