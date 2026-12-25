import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { syncSessionReview } from "../_sessions/review";

type CloseState = Pick<
  Doc<"sessions">,
  "workStatus" | "prState" | "deletedAt" | "shippedAt" | "closedAt"
>;

export function taskShipped(session: Pick<Doc<"sessions">, "prState">): boolean {
  return session.prState === "merged";
}

export function taskClosed(session: Pick<Doc<"sessions">, "workStatus" | "prState" | "deletedAt">): boolean {
  return (
    taskShipped(session) ||
    session.workStatus === "done" ||
    session.deletedAt !== undefined
  );
}

export function taskCloseTimesPatch(
  session: CloseState,
  now: number,
): Pick<Doc<"sessions">, "shippedAt" | "closedAt"> | null {
  const shipped = taskShipped(session);
  const closed = taskClosed(session);
  const shippedAt = shipped ? (session.shippedAt ?? now) : undefined;
  const closedAt = closed ? (session.closedAt ?? shippedAt ?? now) : undefined;
  return shippedAt === session.shippedAt && closedAt === session.closedAt
    ? null
    : { shippedAt, closedAt };
}

/** Brings what follows from a session's status in step with it: its ship and close times, its open asks, and its place on the Board, which always shows Done work. */
export async function reconcileTaskCloseTimes(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (session?.workStatus === undefined) return;
  const patch = taskCloseTimesPatch(session, Date.now());
  if (patch) await ctx.db.patch(sessionId, patch);
  if (session.workStatus === "done" && session.personal) {
    await ctx.db.patch(sessionId, { personal: undefined });
  }
  await syncSessionReview(ctx, sessionId);
}
