import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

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
