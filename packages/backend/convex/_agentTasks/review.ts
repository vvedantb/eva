import { v } from "convex/values";
import { taskReviewActions } from "@eva/shared/taskReview";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  assertTaskNotArchived,
  authMutation,
  hasRepoAccess,
  hasTaskAccess,
} from "../functions";
import { createNotification } from "../notifications";
import { ensureSubscribed } from "../taskSubscribers";
import { authorDisplayName } from "../_mentions/mentionRecipients";
import { createTaskComment } from "../taskComments";
import { applyTaskStatus } from "./mutations";
import { logTaskUpdateActivity } from "./updateTask";

type AuthMutationCtx = MutationCtx & { userId: Id<"users"> };
type ReviewAction = keyof ReturnType<typeof taskReviewActions>;

async function loadReviewableTask(
  ctx: AuthMutationCtx,
  taskId: Id<"agentTasks">,
  action: ReviewAction,
): Promise<Doc<"agentTasks">> {
  const task = await ctx.db.get(taskId);
  if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId))) {
    throw new Error("Task not found");
  }
  await assertTaskNotArchived(ctx.db, task);
  if (!taskReviewActions(task, ctx.userId)[action]) {
    throw new Error("You can't do that on this task now");
  }
  return task;
}

async function setReviewer(
  ctx: AuthMutationCtx,
  task: Doc<"agentTasks">,
  reviewerId: Id<"users">,
): Promise<void> {
  if (reviewerId === task.createdBy) {
    throw new Error("Pick someone other than the task's maker");
  }
  if (task.repoId && !(await hasRepoAccess(ctx.db, task.repoId, reviewerId))) {
    throw new Error("That person can't open this repo");
  }
  const now = Date.now();
  await ctx.db.patch(task._id, {
    assignedTo: reviewerId,
    review: { state: "requested", at: now },
    updatedAt: now,
  });
  await logTaskUpdateActivity(ctx, task, { id: task._id, assignedTo: reviewerId });
  await ensureSubscribed(ctx, task._id, reviewerId);
  if (reviewerId !== ctx.userId) {
    await createNotification(ctx, {
      userId: reviewerId,
      type: "task_assigned",
      title: `${await authorDisplayName(ctx, ctx.userId)} asked you to review "${task.title}"`,
      repoId: task.repoId,
      projectId: task.projectId,
      taskId: task._id,
    });
  }
}

/** Asks one person to review the task: Code review, waiting on them. */
export const requestReview = authMutation({
  args: { id: v.id("agentTasks"), reviewerId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await loadReviewableTask(ctx, args.id, "requestReview");
    await setReviewer(ctx, task, args.reviewerId);
    if (task.status !== "code_review") {
      await applyTaskStatus(ctx, task, "code_review");
    }
    return null;
  },
});

/** Hands an open review to someone else; the old reviewer stops waiting. */
export const reassignReview = authMutation({
  args: { id: v.id("agentTasks"), reviewerId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await loadReviewableTask(ctx, args.id, "reassign");
    if (args.reviewerId === task.assignedTo) return null;
    await setReviewer(ctx, task, args.reviewerId);
    return null;
  },
});

/** The maker withdraws the review: back to In progress, no reviewer. */
export const cancelReview = authMutation({
  args: { id: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await loadReviewableTask(ctx, args.id, "cancel");
    await ctx.db.patch(task._id, {
      assignedTo: undefined,
      review: undefined,
      updatedAt: Date.now(),
    });
    await logTaskUpdateActivity(ctx, task, { id: task._id, assignedTo: null });
    await applyTaskStatus(ctx, task, "in_progress");
    return null;
  },
});

/**
 * The reviewer approves. With a live PR it waits for the merge (the merge
 * moves it to Done); with no PR, or one already merged, it is Done now.
 */
export const approveReview = authMutation({
  args: { id: v.id("agentTasks") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const task = await loadReviewableTask(ctx, args.id, "approve");
    const now = Date.now();
    await ctx.db.patch(task._id, {
      review: { state: "approved", at: now },
      updatedAt: now,
    });
    const waitsForMerge = task.prState === "open" || task.prState === "draft";
    if (!waitsForMerge) {
      await applyTaskStatus(ctx, task, "done");
    }
    if (task.createdBy !== ctx.userId) {
      await createNotification(ctx, {
        userId: task.createdBy,
        type: "status_changed",
        title: `${await authorDisplayName(ctx, ctx.userId)} approved "${task.title}"`,
        message: waitsForMerge ? "Merge the PR to finish it." : undefined,
        repoId: task.repoId,
        projectId: task.projectId,
        taskId: task._id,
      });
    }
    return null;
  },
});

/** The reviewer sends it back with a note: In progress, waiting on the maker. */
export const requestReviewChanges = authMutation({
  args: { id: v.id("agentTasks"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const note = args.note.trim();
    if (note.length === 0) throw new Error("Say what to change");
    const task = await loadReviewableTask(ctx, args.id, "requestChanges");
    await createTaskComment(ctx, task, { content: note, requestsChanges: true });
    const now = Date.now();
    await ctx.db.patch(task._id, {
      review: { state: "changes_requested", at: now },
      updatedAt: now,
    });
    await applyTaskStatus(ctx, task, "in_progress");
    return null;
  },
});
