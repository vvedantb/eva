import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { patchTaskState, reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { isStandaloneWork, loadWorkSession } from "./record";

/**
 * Keeps a standalone session's status in step with Mark done: archiving
 * finishes it, unarchiving puts a finished one back in In progress. Project
 * sessions follow their own status, and a deleted session keeps the one it had.
 */
export async function syncSessionWorkArchive(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  archived: boolean,
): Promise<void> {
  const work = await loadWorkSession(ctx.db, sessionId);
  if (!work || work.deletedAt !== undefined || !isStandaloneWork(work)) return;
  if (archived === (work.workStatus === "done")) return;
  await patchTaskState(ctx, work, { workStatus: archived ? "done" : "in_progress" });
  await reconcileTaskCloseTimes(ctx, sessionId);
}
