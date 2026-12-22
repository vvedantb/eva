import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { readTaskStatus } from "../_sessions/record";

/** Stores a session's status as one of the Board's four, then sets its close times and open asks from it. */
export async function moveToBoardStatus(ctx: MutationCtx, session: Doc<"sessions">): Promise<void> {
  if (session.workStatus === undefined) return;
  const workStatus = readTaskStatus(session.workStatus);
  if (workStatus !== session.workStatus) await ctx.db.patch(session._id, { workStatus });
  await reconcileTaskCloseTimes(ctx, session._id);
}
