import { workStatusPatch } from "./workStatus";
import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { nextTaskBranchName, taskBranchName } from "../_git/branchNames";
import { onProjectTasksChanged } from "../functions";
import { logTaskEvent } from "./taskEvents";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { requestSessionSandboxStop } from "../_sessions/sandbox";
import { getSessionChatOrThrow } from "../_sessionChats/helpers";
import { loadWorkSession, type WorkSession } from "../_sessions/record";
import type { CoordinatorLink } from "../_projects/exchange";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { branchMerged, taskRunPending } from "./settle";
import { startTaskRunTurn } from "./taskRunTurn";

async function needsFreshBranch(
  db: DatabaseReader,
  session: WorkSession,
): Promise<boolean> {
  if (session.deletedAt !== undefined || session.workStatus === "cancelled") return false;
  return await branchMerged(db, session._id, taskBranchName(session));
}

async function moveToFreshBranch(
  ctx: MutationCtx,
  session: WorkSession,
): Promise<string> {
  const branchName = nextTaskBranchName(session);
  await ctx.db.patch(session._id, {
    ...workStatusPatch(session, "in_progress", "run"),
    branchName,
  });
  await logTaskEvent(
    ctx,
    session._id,
    { kind: "auto" },
    { field: "status", oldValue: session.workStatus, newValue: "in_progress" },
  );
  await syncOwnedSessionWithTaskStatus(ctx, session, session.workStatus, "in_progress");
  await reconcileTaskCloseTimes(ctx, session._id);
  if (session.projectId !== undefined) {
    await onProjectTasksChanged(ctx, session.projectId);
  }
  return branchName;
}

export async function reopenMergedTask(
  ctx: MutationCtx,
  session: WorkSession,
  p: {
    userId: Id<"users">;
    message: string;
    attachmentStorageIds?: Id<"_storage">[];
    coordinatorLink?: CoordinatorLink;
  },
): Promise<boolean> {
  if (session.projectId === undefined) return false;
  if (!(await needsFreshBranch(ctx.db, session))) return false;
  if (await taskRunPending(ctx, session._id)) return false;
  const branchName = await moveToFreshBranch(ctx, session);
  if (session.status !== "closed") {
    await requestSessionSandboxStop(ctx, session._id, {
      stopReason: { kind: "task" },
    });
  }
  const reopened = await loadWorkSession(ctx.db, session._id);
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
    const work = await loadWorkSession(ctx.db, session._id);
    if (!work || !(await needsFreshBranch(ctx.db, work))) return null;
    return await moveToFreshBranch(ctx, work);
  },
});
