import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { finishedSessionTaskStatus } from "./sessionTask";
import { isOldQuickTaskSession, loadSessionTask } from "./owner";
import {
  mirrorOwnerIntoSession,
  retireOwnedSession,
  reviveOwnedSession,
} from "./ownedSession";

/**
 * Old shape until `quickTasksToSessions` runs (`isOldQuickTaskSession`): the
 * quick task a Sessions list row stands for, a task with no project that
 * still owns its session. Null for a standalone session or a project's.
 * The session mutations route such a row through the helpers below.
 */
export async function quickTaskOfSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"agentTasks"> | null> {
  const task = await loadSessionTask(ctx.db, session);
  return task && isOldQuickTaskSession(session, task) ? task : null;
}

/**
 * Old shape until `quickTasksToSessions` runs: renames a quick task from its
 * Sessions list row; its session mirrors it.
 */
export async function renameQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  title: string,
): Promise<void> {
  await ctx.db.patch(task._id, { title, updatedAt: Date.now() });
  await mirrorOwnerIntoSession(ctx, { kind: "task", task: { ...task, title } });
}

/**
 * Old shape until `quickTasksToSessions` runs: marks a quick task's session
 * done from its Sessions list row: the task
 * becomes Done or Cancelled (`finishedSessionTaskStatus`) and stays on the
 * Board; a task's own Delete hides it instead.
 */
export async function archiveQuickTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  if (task.status !== "done" && task.status !== "cancelled") {
    await ctx.db.patch(task._id, {
      status: finishedSessionTaskStatus(task.prState),
      updatedAt: Date.now(),
    });
    await reconcileTaskCloseTimes(ctx, task._id);
  }
  await retireOwnedSession(ctx, { kind: "task", taskId: task._id });
}

/**
 * Old shape until `quickTasksToSessions` runs: reopens a finished quick task
 * (Undo on Mark done): a Done or Cancelled
 * one goes back to In progress, and its session is live again.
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
