import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import {
  internalMutation,
  type DatabaseReader,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import { findMainChat } from "../_sessionChats/helpers";
import { syncOwnedSessionWithTaskStatus } from "../_sessions/ownedSession";
import { listOwnerPullRequests, taskPrSummary } from "../_pullRequests/store";
import { taskBranchName } from "../_git/branchNames";
import { notifySubscribers } from "../taskSubscribers";
import { logTaskEvent } from "./taskEvents";
import { onProjectTasksChanged } from "../functions";
import { reconcileTaskCloseTimes } from "./closeTimes";
import { cancelTaskRunSchedule } from "./runState";
import { isTrackedWorkflowRunning } from "../workflowManager";
import { asWorkSession, isProjectSession, loadWorkSession } from "../_sessions/record";

export async function branchMerged(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
  branch: string,
): Promise<boolean> {
  const rows = await listOwnerPullRequests(db, { kind: "session", sessionId });
  return rows.some((row) => row.state === "merged" && row.headBranch === branch);
}

/** The session's branch is already merged, so its next turn starts on a new one. */
export async function needsFreshBranch(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<boolean> {
  const work = asWorkSession(session);
  if (!work || work.deletedAt !== undefined || work.workStatus === "cancelled") {
    return false;
  }
  return await branchMerged(db, work._id, taskBranchName(work));
}

/** A turn is open in the session's chat, or a message waits in its queue. */
export async function chatTurnOrQueuePending(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<boolean> {
  if (await hasOpenChatTurn(db, sessionId)) return true;
  const chat = await findMainChat(db, sessionId);
  if (!chat) return false;
  const queued = await db
    .query("queuedMessages")
    .withIndex("by_parent_and_order", (q) => q.eq("parentId", chat._id))
    .first();
  return queued !== null;
}

/**
 * A run is pending in the session's chat (`chatTurnOrQueuePending`), or its
 * last turn's workflow still runs its tail: publish the branch, open the PR,
 * linked repos. Settling during that tail stopped the sandbox under the
 * publish, which then failed with "Failed to publish session branch" (task
 * #130, 18 Dec 2026). `ownWorkflowId` is the workflow asking: its own tail is
 * ending, so it does not count.
 */
export async function taskRunPending(
  ctx: QueryCtx,
  sessionId: Id<"sessions">,
  ownWorkflowId?: string,
): Promise<boolean> {
  if (await chatTurnOrQueuePending(ctx.db, sessionId)) return true;
  const lastTurn = await ctx.db
    .query("turns")
    .withIndex("by_session_open", (q) =>
      q.eq("sessionId", sessionId).eq("open", false),
    )
    .order("desc")
    .first();
  const workflowId = lastTurn?.workflowId;
  if (workflowId === undefined || workflowId === ownWorkflowId) return false;
  return await isTrackedWorkflowRunning(ctx, workflowId);
}

/**
 * The one rule that closes a project session on its PRs: once every PR it
 * holds is merged or closed and no run is pending, a merged session moves to
 * Done (stage "launched") and retires. One whose PRs only closed stays for a
 * person. Runs when a PR closes and when a turn in the session's chat ends
 * (`settleTaskOnTurnClose`, and the end of the turn's workflow), so a PR
 * merged mid-turn settles once the turn's workflow has published its branch
 * (`taskRunPending`). A standalone session never settles here (#1967): its
 * owner is told (`notifyIfSessionPrsSettled`) and presses Mark as Done. True
 * when the status moved.
 */
export async function settleSessionPrs(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  ownWorkflowId?: string,
): Promise<boolean> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session) return false;
  const projectId = session.projectId;
  if (projectId === undefined) return false;
  if (session.workStatus === "done" || session.workStatus === "cancelled") return false;
  const { prState, prUrl } = await taskPrSummary(ctx.db, sessionId);
  if (prState !== "merged") return false;
  if (await taskRunPending(ctx, sessionId, ownWorkflowId)) return false;

  await ctx.db.patch(sessionId, { workStatus: "done", updatedAt: Date.now() });
  await cancelTaskRunSchedule(ctx, sessionId);
  await notifySubscribers(ctx, {
    sessionId,
    type: "task_complete",
    title: `PR merged — "${session.title}" moved to done`,
    message: `GitHub merged ${prUrl ?? "the PR"}. Task moved to done.`,
    repoId: session.repoId,
  });
  await logTaskEvent(
    ctx,
    sessionId,
    { kind: "pr" },
    { field: "pr", oldValue: undefined, newValue: "merged" },
  );
  await syncOwnedSessionWithTaskStatus(ctx, session, session.workStatus, "done");
  await reconcileTaskCloseTimes(ctx, sessionId);
  await onProjectTasksChanged(ctx, projectId);
  return true;
}

export async function settleTaskOnTurnClose(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isProjectSession(session)) return;
  if (!(await branchMerged(ctx.db, sessionId, taskBranchName(session)))) return;
  await settleSessionPrs(ctx, sessionId);
}

/** `settleSessionPrs` as the last step of a turn's workflow, after its publish. */
export const settleTaskAfterTurn = internalMutation({
  args: { sessionId: v.id("sessions"), workflowId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await settleSessionPrs(ctx, args.sessionId, args.workflowId);
    return null;
  },
});
