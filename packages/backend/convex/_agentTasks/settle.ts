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
import { taskPrSummary } from "../_pullRequests/store";
import { notifySubscribers } from "../taskSubscribers";
import { logTaskActivity } from "../taskActivity";
import { onProjectTasksChanged } from "../functions";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { cancelTaskRunSchedule } from "./runState";

/** A turn is open in the task's chat, or a message waits in its queue. */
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

/**
 * The one rule that closes a task on its PRs: once every PR it holds is
 * merged or closed and no run is pending, a merged task moves to Done
 * (stage "launched") and a closed quick task to Cancelled. A project task
 * whose PRs only closed stays for a person. Runs when a PR closes and when
 * a turn in the task's chat ends, so a PR merged mid-turn settles at the
 * turn's end. True when the status moved.
 */
export async function settleTaskPrs(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<boolean> {
  const task = await ctx.db.get(taskId);
  if (!task) return false;
  if (task.status === "done" || task.status === "cancelled") return false;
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
  await logTaskActivity(
    ctx,
    task._id,
    undefined,
    "pr",
    undefined,
    merged ? "merged" : "closed",
  );
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, newStatus);
  await reconcileTaskCloseTimes(ctx, task._id);
  if (task.projectId !== undefined) {
    await onProjectTasksChanged(ctx, task.projectId);
  }
  return true;
}

/** `settleTaskPrs` at the end of a turn in the task's chat. */
export const settleTaskAfterTurn = internalMutation({
  args: { taskId: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await settleTaskPrs(ctx, args.taskId);
    return null;
  },
});
