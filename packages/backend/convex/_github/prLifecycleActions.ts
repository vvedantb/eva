import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { prLifecycleTransitionValidator } from "../_validators/tableFields";

const RUN_PAST_ACTION_LIMIT_MS = 11 * 60_000;

export type PrLifecycleTransition = Infer<typeof prLifecycleTransitionValidator>;

function foldTransitions(
  pending: PrLifecycleTransition,
  next: PrLifecycleTransition,
): PrLifecycleTransition {
  if (pending.kind !== "reopen") return next;
  if (next.kind === "ready") return { kind: "reopen", asReady: true };
  if (next.kind === "draft") return { kind: "reopen", asReady: false };
  return next;
}

function sameTransition(
  a: PrLifecycleTransition,
  b: PrLifecycleTransition,
): boolean {
  if (a.kind === "reopen" && b.kind === "reopen") return a.asReady === b.asReady;
  return a.kind === b.kind;
}

/**
 * Asks GitHub to move a PR. One action runs per PR: a change asked for while
 * it runs replaces the wanted one, and that same action applies it next.
 */
export async function requestPrLifecycle(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
  transition: PrLifecycleTransition,
): Promise<void> {
  const now = Date.now();
  const running =
    row.lifecycle !== undefined &&
    now - row.lifecycle.startedAt < RUN_PAST_ACTION_LIMIT_MS
      ? row.lifecycle
      : null;
  await ctx.db.patch(row._id, {
    lifecycle:
      running === null
        ? { wanted: transition, startedAt: now }
        : { ...running, wanted: foldTransitions(running.wanted, transition) },
  });
  if (running === null) {
    await ctx.scheduler.runAfter(0, internal._github.prLifecycleRun.run, {
      pullRequestId: row._id,
    });
  }
}

/** The change to apply next. Clears the request once `applied` is the wanted one. */
export const next = internalMutation({
  args: {
    pullRequestId: v.id("pullRequests"),
    applied: v.optional(prLifecycleTransitionValidator),
  },
  returns: v.union(
    v.null(),
    v.object({
      transition: prLifecycleTransitionValidator,
      installationId: v.number(),
      owner: v.string(),
      repo: v.string(),
      prNumber: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.pullRequestId);
    if (!row?.lifecycle) return null;
    const { wanted } = row.lifecycle;
    const repo = await ctx.db.get(row.repoId);
    if (!repo || (args.applied && sameTransition(args.applied, wanted))) {
      await ctx.db.patch(row._id, { lifecycle: undefined });
      return null;
    }
    return {
      transition: wanted,
      installationId: repo.installationId,
      owner: repo.owner,
      repo: repo.name,
      prNumber: row.prNumber,
    };
  },
});

export function selectPrLifecycleTransition(params: {
  enteringCancelled: boolean;
  leavingCancelled: boolean;
  enteringCodeReview: boolean;
  leavingCodeReview: boolean;
  asReadyOnReopen: boolean;
}): PrLifecycleTransition | null {
  if (params.enteringCancelled) return { kind: "close" };
  if (params.leavingCancelled) {
    return { kind: "reopen", asReady: params.asReadyOnReopen };
  }
  if (params.enteringCodeReview) return { kind: "ready" };
  if (params.leavingCodeReview) return { kind: "draft" };
  return null;
}
