import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

/**
 * Reopens a project a person marked Done, and brings its coordinator session
 * back (`syncProjectSession`, scheduled). Every path that adds a task to a
 * project, Reopen, and a message in its coordinator chat call this, so new
 * work never hides under Done.
 */
export async function reopenProject(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (project?.completedAt === undefined) return;
  await ctx.db.patch(projectId, { completedAt: undefined });
  await ctx.scheduler.runAfter(
    0,
    internal._sessions.ownedSession.syncProjectSessionLifecycle,
    { projectId },
  );
}
