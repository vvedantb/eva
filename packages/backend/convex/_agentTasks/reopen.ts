import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { nextTaskBranchName, taskBranchName } from "../_git/branchNames";
import { isEntityArchived } from "../numId";
import { onProjectTasksChanged } from "../functions";
import { logTaskEvent } from "./taskEvents";
import { findOwnedSession, loadSessionTask } from "../_sessions/owner";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { requestSessionSandboxStop } from "../_sessions/sandbox";
import { getSessionChatOrThrow } from "../_sessionChats/helpers";
import type { CoordinatorLink } from "../_projects/exchange";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { branchMerged, taskRunPending } from "./settle";
import { startTaskRunTurn } from "./taskRunTurn";

async function needsFreshBranch(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<boolean> {
  if (isEntityArchived(task) || task.status === "cancelled") return false;
  return await branchMerged(db, task._id, taskBranchName(task));
}

async function moveToFreshBranch(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
): Promise<{ branchName: string; session: Doc<"sessions"> | null }> {
  const branchName = nextTaskBranchName(task);
  await ctx.db.patch(task._id, {
    status: "in_progress",
    branchName,
    updatedAt: Date.now(),
  });
  await logTaskEvent(
    ctx,
    task._id,
    { kind: "auto" },
    { field: "status", oldValue: task.status, newValue: "in_progress" },
  );
  await syncOwnedSessionWithTaskStatus(ctx, task, task.status, "in_progress");
  const session = await findOwnedSession(ctx.db, {
    kind: "task",
    taskId: task._id,
  });
  if (session) await ctx.db.patch(session._id, { branchName });
  await reconcileTaskCloseTimes(ctx, task._id);
  if (task.projectId !== undefined) {
    await onProjectTasksChanged(ctx, task.projectId);
  }
  return { branchName, session };
}

export async function reopenMergedTask(
  ctx: MutationCtx,
  task: Doc<"agentTasks">,
  p: {
    userId: Id<"users">;
    message: string;
    attachmentStorageIds?: Id<"_storage">[];
    coordinatorLink?: CoordinatorLink;
  },
): Promise<boolean> {
  if (task.projectId === undefined) return false;
  if (!(await needsFreshBranch(ctx.db, task))) return false;
  if (await taskRunPending(ctx.db, task._id)) return false;
  const { branchName, session } = await moveToFreshBranch(ctx, task);
  if (session && session.status !== "closed") {
    await requestSessionSandboxStop(ctx, session._id, {
      stopReason: { kind: "task" },
    });
  }
  const reopened = await ctx.db.get(task._id);
  if (!reopened) return false;
  await startTaskRunTurn(ctx, reopened, {
    userId: p.userId,
    note: `Follow-up after your PR merged. This run starts from the latest base on the new branch "${branchName}", and Eva opens a new PR. Your earlier work is already merged; do only this:\n${p.message.trim()}`,
    displayContent: p.message,
    attachmentStorageIds: p.attachmentStorageIds,
    sentViaOrchestrator: p.coordinatorLink !== undefined,
    coordinatorLink: p.coordinatorLink,
  });
  return true;
}

export const reopenTaskOnTurnStart = internalMutation({
  args: { chatId: v.id("sessionChats") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const { session } = await getSessionChatOrThrow(ctx.db, args.chatId);
    const task = await loadSessionTask(ctx.db, session);
    if (!task || !(await needsFreshBranch(ctx.db, task))) return null;
    const { branchName } = await moveToFreshBranch(ctx, task);
    return branchName;
  },
});
