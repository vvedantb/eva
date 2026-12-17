import { isLivePrState } from "@eva/shared";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { createNotification } from "../notifications";
import { isSessionArchived } from "./archive";
import { listOwnerPullRequests, type PrState } from "../_pullRequests/store";
import { isStandaloneSession } from "./owner";

/**
 * Every PR a session holds is settled (merged or closed): the primary's, each
 * linked repo's, and any the agent opened on a side branch. A session with no
 * PR is never settled by this rule.
 */
export function allSessionPrsSettled(states: readonly PrState[]): boolean {
  if (states.length === 0) return false;
  return states.every((state) => state === "merged" || state === "closed");
}

/** One pull request that took part in settling a session. */
export type SettledSessionPr = {
  url: string;
  prNumber?: number;
  merged: boolean;
};

const MARK_DONE_HINT = "Mark the session done when you have finished with it.";

/**
 * Inbox copy for a session whose PRs are now all merged or closed. The
 * session stays live until someone marks it done.
 */
export function sessionPrSettledNotificationCopy(args: {
  sessionTitle: string;
  prs: SettledSessionPr[];
}): { title: string; message: string } {
  const refs = args.prs
    .map((pr) => (pr.prNumber !== undefined ? `PR #${pr.prNumber}` : pr.url))
    .join(", ");

  if (args.prs.length === 1) {
    const pr = args.prs[0];
    return pr.merged
      ? {
          title: `${refs} merged — "${args.sessionTitle}"`,
          message: `${refs} was merged on GitHub (${pr.url}). ${MARK_DONE_HINT}`,
        }
      : {
          title: `${refs} closed — "${args.sessionTitle}"`,
          message: `${refs} was closed on GitHub without merging (${pr.url}). ${MARK_DONE_HINT}`,
        };
  }

  const verb = args.prs.every((pr) => pr.merged) ? "merged" : "closed";
  const urls = args.prs.map((pr) => pr.url).join(", ");
  return {
    title: `${refs} ${verb} — "${args.sessionTitle}"`,
    message: `Every pull request this session opened is now merged or closed: ${urls}. ${MARK_DONE_HINT}`,
  };
}

/**
 * Tells a live standalone session's owner once its last live PR settles.
 * `previousState` is the changed row's state before this event: only a live
 * to settled move notifies, so a duplicate webhook or a close then merge
 * sends one item. The session stays live until someone marks it done
 * (`sessions.markDone`); a project task settles on its own (`settleTaskPrs`).
 */
export async function notifyIfSessionPrsSettled(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  previousState: PrState | undefined,
): Promise<void> {
  if (previousState === undefined || !isLivePrState(previousState)) return;
  const session = await ctx.db.get(sessionId);
  if (!session || !isStandaloneSession(session) || isSessionArchived(session)) {
    return;
  }
  const rows = await listOwnerPullRequests(ctx.db, {
    kind: "session",
    sessionId,
  });
  if (!allSessionPrsSettled(rows.map((row) => row.state))) return;
  const ordered = [...rows].sort(
    (a, b) => Number(b.primary) - Number(a.primary) || a.createdAt - b.createdAt,
  );
  await notifyOwner(
    ctx,
    session,
    ordered.map((row) => ({
      url: row.prUrl,
      prNumber: row.prNumber,
      merged: row.state === "merged",
    })),
  );
}

async function notifyOwner(
  ctx: MutationCtx,
  session: Doc<"sessions">,
  prs: SettledSessionPr[],
): Promise<void> {
  const copy = sessionPrSettledNotificationCopy({
    sessionTitle: session.title,
    prs,
  });
  await createNotification(ctx, {
    userId: session.createdBy ?? session.userId,
    type: "session_archived",
    title: copy.title,
    message: copy.message,
    repoId: session.repoId,
    sessionId: session._id,
  });
}
