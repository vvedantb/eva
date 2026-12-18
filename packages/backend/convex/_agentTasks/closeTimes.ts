import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type CloseState = Pick<
  Doc<"agentTasks">,
  "status" | "prState" | "archivedAt" | "shippedAt" | "closedAt"
>;

export function taskShipped(task: Pick<Doc<"agentTasks">, "status" | "prState">): boolean {
  return task.status === "done" || task.prState === "merged";
}

export function taskClosed(task: Pick<Doc<"agentTasks">, "status" | "prState" | "archivedAt">): boolean {
  return taskShipped(task) || task.status === "cancelled" || task.archivedAt !== undefined;
}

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

export async function reconcileTaskCloseTimes(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const task = await ctx.db.get(taskId);
  if (!task) return;
  const patch = taskCloseTimesPatch(task, Date.now());
  if (patch) await ctx.db.patch(taskId, patch);
}

