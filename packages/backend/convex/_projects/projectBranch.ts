import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { resolveProjectBaseBranch } from "../_agentTasks/resolveBaseBranch";
import { resolveProjectBranchName } from "../_git/branchNames";

/**
 * Moves a new project to its own branch: child-task PRs target
 * `eva/project-<id>` (`resolveTaskWorkflowBaseBranch`), and the branch is
 * created on GitHub from the project base if it does not exist.
 */
export async function startProjectBranch(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  await ctx.db.patch(projectId, { usesProjectBranch: true });
  const project = await ctx.db.get(projectId);
  if (!project) throw new Error("Project not found");
  await ensureProjectBranchLater(ctx, project);
}

/**
 * Schedules the GitHub write that creates a project's branch from its base.
 * Runs on project start and when a person renames the branch.
 */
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
