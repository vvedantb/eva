import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { resolveProjectBranchName } from "../_git/branchNames";

type RepoBaseBranchSource = Pick<
  Doc<"githubRepos">,
  "defaultBaseBranch"
> | null;

function firstBranchOrFallback(
  ...candidates: Array<string | undefined>
): string {
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return FALLBACK_GIT_BASE_BRANCH;
}

type TaskProjectSource = Pick<
  Doc<"projects">,
  "_id" | "repoId" | "branchName" | "branchVersion" | "usesProjectBranch"
> | null;

/**
 * The branch a task works from and opens its PR to. A child task of a project
 * with a project branch (`usesProjectBranch`) targets that branch, but only in
 * the project's home repo: the branch exists nowhere else. Any other task
 * (a linked or other repo too) uses its own base, else the repo default.
 */
export function resolveTaskWorkflowBaseBranch(
  task: Pick<Doc<"agentTasks">, "baseBranch" | "repoId">,
  project: TaskProjectSource,
  repo: RepoBaseBranchSource,
): string {
  if (
    project?.usesProjectBranch === true &&
    task.repoId === project.repoId
  ) {
    return resolveProjectBranchName(project._id, project);
  }
  return firstBranchOrFallback(task.baseBranch, repo?.defaultBaseBranch);
}

/** `resolveTaskWorkflowBaseBranch` with the task's project and repo loaded. */
export async function loadTaskBaseBranch(
  db: DatabaseReader,
  task: Pick<Doc<"agentTasks">, "baseBranch" | "projectId" | "repoId">,
  repo?: RepoBaseBranchSource,
): Promise<string> {
  const [project, loadedRepo] = await Promise.all([
    task.projectId !== undefined ? db.get(task.projectId) : null,
    repo !== undefined
      ? repo
      : task.repoId !== undefined
        ? db.get(task.repoId)
        : null,
  ]);
  return resolveTaskWorkflowBaseBranch(task, project, loadedRepo);
}

/** A new task's base branch: the explicit pick, else the repo default. */
export function resolveNewTaskBaseBranch(
  explicitBaseBranch: string | undefined,
  repo: RepoBaseBranchSource,
): string {
  return firstBranchOrFallback(explicitBaseBranch, repo?.defaultBaseBranch);
}

/** A project's base branch; a blank one counts as missing. */
export function resolveProjectBaseBranch(
  project: Pick<Doc<"projects">, "baseBranch">,
  repo: RepoBaseBranchSource,
): string {
  return firstBranchOrFallback(project.baseBranch, repo?.defaultBaseBranch);
}
