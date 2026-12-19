import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import { isProjectSession, withWorkRecord } from "./record";

/** True for Done and Cancelled. */
export function isTerminalTaskStatus(status: Doc<"agentTasks">["status"]) {
  return status === "done" || status === "cancelled";
}

async function isFinishedProjectSession(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<boolean> {
  if (!isProjectSession(session)) return false;
  const work = await withWorkRecord(ctx.db, session);
  return work !== null && isTerminalTaskStatus(work.workStatus);
}

/** Unarchives a finished project session while a turn runs in it. */
export async function holdFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isSessionArchived(session)) return;
  if (!(await isFinishedProjectSession(ctx, session))) return;
  await unarchiveSession(ctx, sessionId, { touch: false });
}

/** Archives a finished project session again once its turn ends. */
export async function releaseFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || isSessionArchived(session)) return;
  if (!(await isFinishedProjectSession(ctx, session))) return;
  await archiveSession(ctx, session);
}
