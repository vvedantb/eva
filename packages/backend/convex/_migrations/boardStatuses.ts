import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { logTaskEvent } from "../_agentTasks/taskEvents";
import { readTaskStatus } from "../_sessions/record";

/** Stores a session's status as one of the Board's four, leaves a line in its chat that names the old one, then sets its close times and open asks. */
export async function moveToBoardStatus(ctx: MutationCtx, session: Doc<"sessions">): Promise<void> {
  if (session.workStatus === undefined) return;
  const workStatus = readTaskStatus(session.workStatus);
  if (workStatus !== session.workStatus) {
    await ctx.db.patch(session._id, { workStatus });
    await logTaskEvent(ctx, session._id, { kind: "migration" }, {
      field: "status",
      oldValue: session.workStatus,
      newValue: workStatus,
    });
  }
  await reconcileTaskCloseTimes(ctx, session._id);
}
