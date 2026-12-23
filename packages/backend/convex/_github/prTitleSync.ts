import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  internalQuery,
  type DatabaseReader,
  type MutationCtx,
} from "../_generated/server";
import { findPullRequestByUrl, type PrOwner } from "../_pullRequests/store";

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

/**
 * Run when a new pull request is recorded: a rename that came while GitHub
 * created it found no pull request to update.
 */
export async function syncPrTitleIfRenamed(
  ctx: MutationCtx,
  { prUrl, sentTitle }: { prUrl: string; sentTitle: string },
): Promise<void> {
  const row = await findPullRequestByUrl(ctx.db, prUrl);
  if (!row) return;
  const title = await ownerTitle(ctx.db, row.owner);
  if (title === null || title === sentTitle.trim()) return;
  await schedulePrTitleSync(ctx, { repoId: row.repoId, prUrl });
}

async function ownerTitle(
  db: DatabaseReader,
  owner: PrOwner,
): Promise<string | null> {
  const doc =
    owner.kind === "session"
      ? await db.get(owner.sessionId)
      : await db.get(owner.projectId);
  return doc?.title.trim() || null;
}

/** The title a pull request should carry now: its session's or project's. */
export const getOwnerTitle = internalQuery({
  args: { prUrl: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { prUrl }) => {
    const row = await findPullRequestByUrl(ctx.db, prUrl);
    return row === null ? null : await ownerTitle(ctx.db, row.owner);
  },
});
