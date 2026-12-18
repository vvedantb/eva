import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { retireOwnedSession } from "./ownedSession";

async function recordSessionOf(
  ctx: MutationCtx,
  task: Pick<Doc<"agentTasks">, "_id">,
): Promise<Doc<"sessions"> | null> {
  const sessions = await ctx.db
    .query("sessions")
    .withIndex("by_owner_task", (q) => q.eq("owner.taskId", task._id))
    .take(10);
  return sessions.find((session) => session.owner.kind === "standalone") ?? null;
}

export async function deleteRecordSession(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<void> {
  const session = await recordSessionOf(ctx, task);
  if (!session || session.deletedAt !== undefined) return;
  await retireOwnedSession(ctx, { kind: "task", taskId: task._id });
  await ctx.db.patch(session._id, { deletedAt: Date.now() });
  await ctx.db.patch(task._id, { status: task.status });
  await reconcileTaskCloseTimes(ctx, task._id);
}

export async function restoreRecordSession(
  ctx: MutationCtx,
  task: Pick<Doc<"agentTasks">, "_id">,
): Promise<void> {
  const session = await recordSessionOf(ctx, task);
  if (!session || session.deletedAt === undefined) return;
  await ctx.db.patch(session._id, { deletedAt: undefined });
}
