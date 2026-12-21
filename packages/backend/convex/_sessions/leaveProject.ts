import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { loadWorkSession } from "./record";

/**
 * A project session leaves its project and becomes a standalone session: it
 * keeps its chat, branch and PRs. A Draft stays a Draft.
 */
export async function taskLeavesProject(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
): Promise<void> {
  const session = await loadWorkSession(ctx.db, sessionId);
  if (!session) return;
  const becomesSession = session.workStatus !== "draft" && session.origin !== "session";
  await ctx.db.patch(sessionId, {
    projectId: undefined,
    origin: becomesSession ? "session" : session.origin,
  });
}
