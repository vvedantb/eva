import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { assertProjectNotArchived } from "../functions";
import { resolveProjectBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { resolveProjectBranchName } from "../_git/branchNames";

export async function startProjectBranch(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");
  if (project.usesProjectBranch !== true) {
    await ctx.db.patch(projectId, { usesProjectBranch: true });
  }
  await ensureProjectBranchLater(ctx, { ...project, usesProjectBranch: true });
}

export const startProjectBranchForCoordinator = internalMutation({
  args: { projectId: v.string() },
  returns: v.object({ branch: v.string() }),
  handler: async (ctx, args) => {
    const projectId = ctx.db.normalizeId("projects", args.projectId);
    const project = projectId ? await ctx.db.get(projectId) : null;
    if (!project) throw new Error("Project not found");
    assertProjectNotArchived(project);
    await startProjectBranch(ctx, project._id);
    return { branch: resolveProjectBranchName(project._id, project) };
  },
});

export async function ensureProjectBranchLater(
  ctx: MutationCtx,
  project: Doc<"projects">,
): Promise<void> {
  if (project.usesProjectBranch !== true) return;
  const repo = await ctx.db.get(project.repoId);
  if (!repo) throw new Error("Repository not found");
  await ctx.scheduler.runAfter(
    0,
    internal._projects.projectBranchActions.ensureProjectBranch,
    {
      installationId: repo.installationId,
      owner: repo.owner,
      name: repo.name,
      branch: resolveProjectBranchName(project._id, project),
      baseBranch: resolveProjectBaseBranch(project, repo),
      attempt: 1,
    },
  );
}
