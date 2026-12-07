import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  archiveSession,
  isSessionArchived,
  ownerDisabledAutoArchive,
  unarchiveSession,
} from "./archive";
import { sessionOwnerTaskId } from "./owner";

/** Task statuses that retire the task's session. */
export function isTerminalTaskStatus(status: Doc<"agentTasks">["status"]) {
  return status === "done" || status === "cancelled";
}

/** The finished (Done or Cancelled) task a session belongs to, or null. */
async function finishedSessionTask(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"agentTasks"> | null> {
  const taskId = sessionOwnerTaskId(session);
  if (taskId === undefined) return null;
  const task = await ctx.db.get(taskId);
  return task && isTerminalTaskStatus(task.status) ? task : null;
}

/**
 * A chat turn opened in a finished task's session (a message, not a Run,
 * which reopens the task). The pending sandbox delete is held off while the
 * turn runs: clearing the archive cancels it (`maybeDeleteSessionSandbox`).
 */
export async function holdFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isSessionArchived(session)) return;
  if (!(await finishedSessionTask(ctx, session))) return;
  await unarchiveSession(ctx, sessionId, { touch: false });
}

/**
 * The turn in a finished task's session ended: archive the session again,
 * which restarts the 48h delete grace. The sandbox is not stopped here; the
 * idle pause stops it, and the delete only runs on a stopped sandbox.
 */
export async function releaseFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || isSessionArchived(session)) return;
  if (!(await finishedSessionTask(ctx, session))) return;
  if (await ownerDisabledAutoArchive(ctx.db, session)) return;
  await archiveSession(ctx, session);
}
