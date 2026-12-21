import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type CloseState = Pick<
  Doc<"sessions">,
  "workStatus" | "prState" | "deletedAt" | "shippedAt" | "closedAt"
>;

export function taskShipped(session: Pick<Doc<"sessions">, "workStatus" | "prState">): boolean {
  return session.workStatus === "done" || session.prState === "merged";
}

export function taskClosed(session: Pick<Doc<"sessions">, "workStatus" | "prState" | "deletedAt">): boolean {
  return taskShipped(session) || session.workStatus === "cancelled" || session.deletedAt !== undefined;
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

export async function reconcileTaskCloseTimes(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (session?.workStatus === undefined) return;
  const patch = taskCloseTimesPatch(session, Date.now());
  if (patch) await ctx.db.patch(sessionId, patch);
}
