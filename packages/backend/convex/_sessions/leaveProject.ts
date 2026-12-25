import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { loadWorkSession } from "./record";

/**
 * A project session leaves its project and becomes a standalone session: it
 * keeps its chat, branch and PRs, and once started the project's place on or
 * off the Board. A Draft stays a Draft.
 */
export async function taskLeavesProject(
  ctx: MutationCtx,
  sessionId: Id<"sessions">,
  projectId: Id<"projects">,
): Promise<void> {
  const [session, project] = await Promise.all([
    loadWorkSession(ctx.db, sessionId),
    ctx.db.get(projectId),
  ]);
  if (!session) return;
  const becomesSession = session.workStatus !== "draft" && session.origin !== "session";
  const started = session.workStatus === "in_progress" || session.workStatus === "done";
  await ctx.db.patch(sessionId, {
    projectId: undefined,
    personal: started ? project?.personal : undefined,
    origin: becomesSession ? "session" : session.origin,
  });
}
