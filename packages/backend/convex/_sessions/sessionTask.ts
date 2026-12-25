import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { isStandaloneWork, loadWorkSession } from "./record";

/**
 * Keeps a standalone session's status in step with Mark done: archiving
 * finishes it, unarchiving puts a finished one back in In progress. Project
 * sessions follow their own status.
 */
export async function syncSessionWorkArchive(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  archived: boolean,
): Promise<void> {
  const work = await loadWorkSession(ctx.db, sessionId);
  if (!work || !isStandaloneWork(work)) return;
  if (archived === (work.workStatus === "done")) return;
  await ctx.db.patch(sessionId, { workStatus: archived ? "done" : "in_progress" });
  await reconcileTaskCloseTimes(ctx, sessionId);
}
