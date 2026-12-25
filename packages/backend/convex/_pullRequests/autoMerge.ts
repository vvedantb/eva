import { v } from "convex/values";
import { isLivePrState } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";
import {
  internalMutation,
  type MutationCtx,
  type QueryCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import { createNotification } from "../notifications";
import { PR_WATCH_CLAIM_MS } from "./watchEvaluate";

/** The automation that may merge this PR without a person, if there is one. */
export async function autoMergeAutomation(
  ctx: QueryCtx | MutationCtx,
  pr: Doc<"pullRequests">,
): Promise<Doc<"automations"> | null> {
  const { owner } = pr;
  if (owner.kind !== "session" || !pr.primary || !isLivePrState(pr.state)) {
    return null;
  }
  const run = await ctx.db
    .query("automationRuns")
    .withIndex("by_created_session", (q) =>
      q.eq("createdSessionId", owner.sessionId),
    )
    .first();
  if (run?.eventKind !== "main_ci_failed") return null;
  const automation = await ctx.db.get(run.automationId);
  return automation?.enabled === true &&
    automation.deletedAt === undefined &&
    automation.autoMerge === true
    ? automation
    : null;
}

async function reviewAllows(
  ctx: MutationCtx,
  pr: Doc<"pullRequests">,
  headSha: string,
): Promise<boolean> {
  const review = await ctx.db
    .query("prReviews")
    .withIndex("by_pr_url", (q) => q.eq("prUrl", pr.prUrl))
    .first();
  switch (review?.state.kind) {
    case undefined:
    case "running":
    case "reported":
      return false;
    case "settled":
      return review.state.confirmed === 0 || review.headSha !== headSha;
    default:
      return true;
  }
}

/**
 * Starts the merge of a green automation PR. Called when its checks pass and
 * when Eva's review of it ends, because either can be the last to finish.
 */
export async function requestAutoMerge(
  ctx: MutationCtx,
  pr: Doc<"pullRequests">,
): Promise<void> {
  const headSha = pr.watch?.headSha;
  if (
    headSha === undefined ||
    pr.watch?.ciState !== "green" ||
    pr.watch.conflicting
  ) {
    return;
  }
  const now = Date.now();
  const last = pr.autoMerge;
  if (last?.kind === "held" && last.headSha === headSha) return;
  if (last?.kind === "merging" && now - last.startedAt < PR_WATCH_CLAIM_MS) return;
  if ((await autoMergeAutomation(ctx, pr)) === null) return;
  if (!(await reviewAllows(ctx, pr, headSha))) return;
  const repo = await ctx.db.get(pr.repoId);
  if (repo === null) return;
  await ctx.db.patch(pr._id, {
    autoMerge: { kind: "merging", headSha, startedAt: now },
  });
  await ctx.scheduler.runAfter(
    0,
    internal._pullRequests.autoMergeAction.merge,
    {
      pullRequestId: pr._id,
      headSha,
      owner: repo.owner,
      name: repo.name,
      installationId: repo.installationId,
      prNumber: pr.prNumber,
    },
  );
}

/** Drops the claim. The PR watch asks again after its next check. */
export const release = internalMutation({
  args: { pullRequestId: v.id("pullRequests"), headSha: v.string() },
  returns: v.null(),
  handler: async (ctx, { pullRequestId, headSha }) => {
    const pr = await ctx.db.get(pullRequestId);
    if (pr?.autoMerge?.kind !== "merging" || pr.autoMerge.headSha !== headSha) {
      return null;
    }
    await ctx.db.patch(pullRequestId, { autoMerge: undefined });
    await ctx.scheduler.runAfter(
      0,
      internal._pullRequests.watch.checkAgainSoon,
      { pullRequestId },
    );
    return null;
  },
});

export const hold = internalMutation({
  args: {
    pullRequestId: v.id("pullRequests"),
    headSha: v.string(),
    reason: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { pullRequestId, headSha, reason }) => {
    const pr = await ctx.db.get(pullRequestId);
    if (pr?.autoMerge?.kind !== "merging" || pr.autoMerge.headSha !== headSha) {
      return null;
    }
    await ctx.db.patch(pullRequestId, {
      autoMerge: { kind: "held", headSha, reason },
    });
    const automation = await autoMergeAutomation(ctx, pr);
    if (automation === null || pr.owner.kind !== "session") return null;
    await createNotification(ctx, {
      userId: automation.createdBy,
      title: `Fix for the default branch needs your merge: #${pr.prNumber}`,
      message: reason,
      repoId: pr.repoId,
      sessionId: pr.owner.sessionId,
      urgency: "high",
    });
    return null;
  },
});
