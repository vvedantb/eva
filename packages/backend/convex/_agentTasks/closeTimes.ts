import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type CloseState = Pick<
  Doc<"agentTasks">,
  "status" | "prState" | "archivedAt" | "shippedAt" | "closedAt"
>;

/** Its PR merged, or a person or the merge webhook marked it Done. */
export function taskShipped(task: Pick<Doc<"agentTasks">, "status" | "prState">): boolean {
  return task.status === "done" || task.prState === "merged";
}

/** It left the open list: shipped, cancelled or archived. */
export function taskClosed(task: Pick<Doc<"agentTasks">, "status" | "prState" | "archivedAt">): boolean {
  return taskShipped(task) || task.status === "cancelled" || task.archivedAt !== undefined;
}

/**
 * The `shippedAt` / `closedAt` patch that makes them match the task's state
 * now: stamped at `now` when it ships or closes, cleared when it reopens,
 * left alone otherwise. Null when nothing changes.
 */
export function taskCloseTimesPatch(
  task: CloseState,
  now: number,
): Pick<Doc<"agentTasks">, "shippedAt" | "closedAt"> | null {
  const shipped = taskShipped(task);
  const closed = taskClosed(task);
  const shippedAt = shipped ? (task.shippedAt ?? now) : undefined;
  const closedAt = closed ? (task.closedAt ?? shippedAt ?? now) : undefined;
  return shippedAt === task.shippedAt && closedAt === task.closedAt
    ? null
    : { shippedAt, closedAt };
}

/**
 * Keeps a task's ship and close times in step with its status, PR and
 * archive. Reads the stored task, so it is safe to call after any write that
 * may open or close it: the status setters, the PR summary sync, archive
 * and unarchive. The project progress chart reads these times.
 */
export async function reconcileTaskCloseTimes(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const task = await ctx.db.get(taskId);
  if (!task) return;
  const patch = taskCloseTimesPatch(task, Date.now());
  if (patch) await ctx.db.patch(taskId, patch);
}

