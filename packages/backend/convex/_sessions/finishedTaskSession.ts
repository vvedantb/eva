import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import { isProjectSession } from "./record";

/** True for Done and Cancelled. */
export function isTerminalTaskStatus(status: NonNullable<Doc<"sessions">["workStatus"]>) {
  return status === "done" || status === "cancelled";
}

function isFinishedProjectSession(session: Doc<"sessions">): boolean {
  return (
    isProjectSession(session) &&
    session.workStatus !== undefined &&
    isTerminalTaskStatus(session.workStatus)
  );
}

/** Unarchives a finished project session while a turn runs in it. */
export async function holdFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isSessionArchived(session)) return;
  if (!isFinishedProjectSession(session)) return;
  await unarchiveSession(ctx, sessionId, { touch: false });
}

/** Archives a finished project session again once its turn ends. */
export async function releaseFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || isSessionArchived(session)) return;
  if (!isFinishedProjectSession(session)) return;
  await archiveSession(ctx, session);
}
