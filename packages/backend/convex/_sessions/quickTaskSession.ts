import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { archiveAgentTask } from "../functions";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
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

/** Archives a quick task from its Sessions list row, as the task's own Archive. */
export async function archiveQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  await archiveAgentTask(ctx, task._id);
  await retireOwnedSession(ctx, { kind: "task", taskId: task._id });
}

/**
 * Restores a finished quick task from the Sessions list's Finished group: it
 * leaves the archive, a Done or Cancelled one goes back to In progress, and
 * its session is live again.
 */
export async function restoreQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  const finished = task.status === "done" || task.status === "cancelled";
  await ctx.db.patch(task._id, {
    archivedAt: undefined,
    ...(finished ? { status: "in_progress" as const } : {}),
    updatedAt: Date.now(),
  });
  await reconcileTaskCloseTimes(ctx, task._id);
  await reviveOwnedSession(ctx, { kind: "task", taskId: task._id });
}
