import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import { asWorkSession, isProjectSession } from "./record";
import type { TaskStatus } from "@eva/shared/taskMeta";

/** True for Done, which archives the session. */
export function isTerminalTaskStatus(status: TaskStatus): boolean {
  return status === "done";
}

function isFinishedProjectSession(session: Doc<"sessions">): boolean {
  const work = asWorkSession(session);
  return work !== null && isProjectSession(work) && isTerminalTaskStatus(work.workStatus);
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
