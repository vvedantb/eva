import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { hasRepoAccess } from "../functions";
import { forgetPreparedContents } from "../_repoSnapshots/comparison";
import { repoDisplayLabel } from "../_githubRepos/helpers";
import { cancelTrackedWorkflow } from "../workflowManager";

const MAX_REPOS_PER_COMPUTER = 100;

export const preparedRepoValidator = v.object({
  label: v.string(),
  state: v.union(
    v.literal("ready"),
    v.literal("preparing"),
    v.literal("waiting"),
    v.literal("failed"),
  ),
  problem: v.optional(v.string()),
});
type PreparedRepo = Infer<typeof preparedRepoValidator>;

async function rowsOf(
  ctx: QueryCtx,
  computerId: Id<"computers">,
): Promise<Doc<"computerSnapshots">[]> {
  return await ctx.db
    .query("computerSnapshots")
    .withIndex("by_computer_and_repo", (q) => q.eq("computerId", computerId))
    .take(MAX_REPOS_PER_COMPUTER);
}

function stateOf({ ready, build }: Doc<"computerSnapshots">): Omit<PreparedRepo, "label"> | null {
  if (ready) {
    const { warning, differences } = ready;
    const problem = [warning, differences && `not the same as in the cloud: ${differences}`];
    return { state: "ready", problem: problem.filter(Boolean).join("; ") || undefined };
  }
  switch (build.kind) {
    case "idle":
      return null;
    case "waiting":
      return { state: "waiting", problem: build.error };
    case "running":
      return { state: "preparing" };
    case "failed":
      return { state: "failed", problem: build.error };
  }
}

/** The apps that a computer prepared, for its owner. */
export async function preparedRepos(
  ctx: QueryCtx & { userId: Id<"users"> },
  computerId: Id<"computers">,
): Promise<PreparedRepo[]> {
  const shown = await Promise.all(
    (await rowsOf(ctx, computerId)).map(async (row) => {
      const state = stateOf(row);
      if (!state) return null;
      const [repo, allowed] = await Promise.all([
        ctx.db.get(row.repoId),
        hasRepoAccess(ctx.db, row.repoId, ctx.userId),
      ]);
      return repo && allowed ? { label: repoDisplayLabel(repo), ...state } : null;
    }),
  );
  return shown.filter((entry) => entry !== null);
}

/** For a computer that its owner removes. Its connector deletes the images itself. */
export async function dropSnapshots(
  ctx: MutationCtx,
  computerId: Id<"computers">,
): Promise<void> {
  for (const { _id, build, repoId } of await rowsOf(ctx, computerId)) {
    if (build.kind === "running") await cancelTrackedWorkflow(ctx, build.workflowId);
    await ctx.db.delete(_id);
    await forgetPreparedContents(ctx, repoId, computerId);
  }
}
