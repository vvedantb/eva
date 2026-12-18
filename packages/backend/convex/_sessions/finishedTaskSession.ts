import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  archiveSession,
  isSessionArchived,
  unarchiveSession,
} from "./archive";
import { sessionOwnerTaskId } from "./owner";

export function isTerminalTaskStatus(status: Doc<"agentTasks">["status"]) {
  return status === "done" || status === "cancelled";
}

async function finishedSessionTask(
  ctx: MutationCtx,
  session: Doc<"sessions">,
): Promise<Doc<"agentTasks"> | null> {
  const taskId = sessionOwnerTaskId(session);
  if (taskId === undefined) return null;
  const task = await ctx.db.get(taskId);
  return task && isTerminalTaskStatus(task.status) ? task : null;
}

export async function holdFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || !isSessionArchived(session)) return;
  if (!(await finishedSessionTask(ctx, session))) return;
  await unarchiveSession(ctx, sessionId, { touch: false });
}

export async function releaseFinishedTaskSession(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await ctx.db.get(sessionId);
  if (!session || isSessionArchived(session)) return;
  if (!(await finishedSessionTask(ctx, session))) return;
  await archiveSession(ctx, session);
}
