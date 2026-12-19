import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import { isStandaloneWork, loadWorkSession } from "./record";

type TaskStatus = NonNullable<Doc<"sessions">["workStatus"]>;

function isFinished(status: TaskStatus): boolean {
  return status === "done" || status === "cancelled";
}

/** A standalone session's status when it is marked done: Done with a merged or open PR, else Cancelled. */
export function finishedSessionTaskStatus(
  prState: Doc<"sessions">["prState"],
): TaskStatus {
  return prState === undefined || prState === "closed" ? "cancelled" : "done";
}

function liveSessionTaskStatus(prState: Doc<"sessions">["prState"]): TaskStatus {
  return prState === "open" ? "code_review" : "in_progress";
}

/**
 * Keeps a standalone session's status in step with Mark done: archiving
 * finishes it (`finishedSessionTaskStatus`), unarchiving makes a finished one
 * live again. Project sessions follow their own status.
 */
export async function syncSessionWorkArchive(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  archived: boolean,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isStandaloneWork(session)) return;
  const work = await loadWorkSession(ctx.db, sessionId);
  if (!work) return;
  const finished = isFinished(work.workStatus);
  const workStatus = archived
    ? finished
      ? work.workStatus
      : finishedSessionTaskStatus(work.prState)
    : finished
      ? liveSessionTaskStatus(work.prState)
      : work.workStatus;
  if (workStatus === work.workStatus) return;
  await ctx.db.patch(sessionId, { workStatus });
  await reconcileTaskCloseTimes(ctx, sessionId);
}
