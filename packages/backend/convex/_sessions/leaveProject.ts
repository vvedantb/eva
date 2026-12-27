import { patchTaskState } from "../_agentTasks/closeTimes";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { loadWorkSession } from "./record";

/**
 * A project session leaves its project and becomes a standalone session: it
 * keeps its chat, branch and PRs, and until Done the project's place on or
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
  await patchTaskState(ctx, sessionId, {
    projectId: undefined,
    inboxProjectRepoId: undefined,
    personal:
      session.workStatus === "todo" || session.workStatus === "in_progress"
        ? project?.personal
        : undefined,
    origin: becomesSession ? "session" : session.origin,
  });
}
