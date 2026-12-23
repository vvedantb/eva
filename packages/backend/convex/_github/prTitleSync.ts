import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { internalQuery, type MutationCtx } from "../_generated/server";
import { findPullRequestByUrl } from "../_pullRequests/store";

export async function schedulePrTitleSync(
  ctx: MutationCtx,
  args: { repoId: Id<"githubRepos">; prUrl: string },
): Promise<void> {
  const repo = await ctx.db.get(args.repoId);
  if (!repo) return;

  await ctx.scheduler.runAfter(0, internal.taskWorkflowActions.updatePrTitle, {
    installationId: repo.installationId,
    repoOwner: repo.owner,
    repoName: repo.name,
    prUrl: args.prUrl,
  });
}

/** The title a pull request should carry now: its session's or project's. */
export const getOwnerTitle = internalQuery({
  args: { prUrl: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { prUrl }) => {
    const row = await findPullRequestByUrl(ctx.db, prUrl);
    if (!row) return null;
    const owner =
      row.owner.kind === "session"
        ? await ctx.db.get(row.owner.sessionId)
        : await ctx.db.get(row.owner.projectId);
    return owner?.title.trim() || null;
  },
});
