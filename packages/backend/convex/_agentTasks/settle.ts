import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { findMainChat } from "../_sessionChats/helpers";
import { findOwnedSession } from "../_sessions/owner";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import {
  listOwnerPullRequests,
  taskPrOwner,
  taskPrSummary,
} from "../_pullRequests/store";
import { taskBranchName } from "../_git/branchNames";
import { notifySubscribers } from "../taskSubscribers";
import { logTaskEvent } from "./taskEvents";
import { onProjectTasksChanged } from "../functions";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { cancelTaskRunSchedule } from "./runState";

export async function branchMerged(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
  branch: string,
): Promise<boolean> {
  const rows = await listOwnerPullRequests(db, await taskPrOwner(db, taskId));
  return rows.some((row) => row.state === "merged" && row.headBranch === branch);
}

export async function taskRunPending(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<boolean> {
  const session = await findOwnedSession(db, { kind: "task", taskId });
  if (!session) return false;
  if (await hasOpenChatTurn(db, session._id)) return true;
  const chat = await findMainChat(db, session._id);
  if (!chat) return false;
  const queued = await db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
    .first();
  return queued !== null;
}

export async function settleTaskPrs(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<boolean> {
  const task = await ctx.db.get(taskId);
  if (!task) return false;
  if (task.status === "done" || task.status === "cancelled") return false;
  const session = await findOwnedSession(ctx.db, { kind: "task", taskId });
  if (session?.owner.kind === "standalone") return false;
  const { prState, prUrl } = await taskPrSummary(ctx.db, taskId);
  if (prState !== "merged" && prState !== "closed") return false;
  const merged = prState === "merged";
  if (!merged && task.projectId !== undefined) return false;
  if (await taskRunPending(ctx.db, taskId)) return false;

  const newStatus = merged ? "done" : "cancelled";
  await ctx.db.patch(task._id, { status: newStatus, updatedAt: Date.now() });
  await cancelTaskRunSchedule(ctx, task._id);
  await notifySubscribers(ctx, {
    taskId: task._id,
    type: merged ? "task_complete" : "system",
    title: merged
      ? `PR merged — "${task.title}" moved to done`
      : `PR closed — "${task.title}" moved to cancelled`,
    message: merged
      ? `GitHub merged ${prUrl ?? "the PR"}. Task moved to done.`
      : `GitHub closed ${prUrl ?? "the PR"} without merge. Task moved to cancelled.`,
    repoId: task.repoId,
  });
  await logTaskEvent(
    ctx,
    task._id,
    { kind: "pr" },
    { field: "pr", oldValue: undefined, newValue: merged ? "merged" : "closed" },
  );
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, newStatus);
  await reconcileTaskCloseTimes(ctx, task._id);
  if (task.projectId !== undefined) {
    await onProjectTasksChanged(ctx, task.projectId);
  }
  return true;
}

export async function settleTaskOnTurnClose(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (session?.owner.kind !== "task") return;
  const task = await ctx.db.get(session.owner.taskId);
  if (!task) return;
  if (!(await branchMerged(ctx.db, task._id, taskBranchName(task)))) return;
  await settleTaskPrs(ctx, task._id);
}

export const settleTaskAfterTurn = internalMutation({
  args: { taskId: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await settleTaskPrs(ctx, args.taskId);
    return null;
  },
});
