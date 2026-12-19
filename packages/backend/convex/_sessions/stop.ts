import { v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import {
  authMutation,
  getProjectWithAccess,
  getSessionWithAccess,
} from "../functions";
import { hasOpenChatTurn } from "../_chat/turnProjection";
import type { SessionChatContext } from "../_sessionChats/helpers";
import { stopTaskRun } from "../_agentTasks/taskRunTurn";
import { cancelChatExecution } from "./execution";
import { findCoordinatorSession } from "./owner";
import { withWorkRecord } from "./record";
import { requestSessionSandboxStop } from "./sandbox";

/** Stops a chat's turn, and its session's task run when it is a piece of work. */
export async function stopChat(
  ctx: MutationCtx,
  context: SessionChatContext,
): Promise<void> {
  const work = await withWorkRecord(ctx.db, context.session);
  if (work) await stopTaskRun(ctx, work);
  await cancelChatExecution(ctx, context, { holdQueue: true });
}

async function sessionIsHeld(
  db: DatabaseReader,
  session: Doc<"sessions">,
): Promise<boolean> {
  return await hasOpenChatTurn(db, session._id);
}

export const SANDBOX_HELD_ERROR =
  "An agent is still working in this sandbox. Stop the agent first, or wait for it to finish.";

/**
 * The sandbox Stop button. Returns the session whose sandbox is stopping, or
 * null when the project has no coordinator session yet.
 */
export const stopWorkSandbox = authMutation({
  args: {
    target: v.union(
      v.object({ sessionId: v.id("sessions") }),
      v.object({ projectId: v.id("projects") }),
    ),
  },
  returns: v.union(v.id("sessions"), v.null()),
  handler: async (ctx, { target }): Promise<Id<"sessions"> | null> => {
    const session =
      "sessionId" in target
        ? await getSessionWithAccess(ctx.db, target.sessionId, ctx.userId)
        : await findCoordinatorSession(
            ctx.db,
            (await getProjectWithAccess(ctx.db, target.projectId, ctx.userId))._id,
          );
    if (!session) return null;
    if (await sessionIsHeld(ctx.db, session)) throw new Error(SANDBOX_HELD_ERROR);
    await requestSessionSandboxStop(ctx, session._id);
    return session._id;
  },
});
