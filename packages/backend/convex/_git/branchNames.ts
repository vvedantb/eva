import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";
import type { Doc, Id } from "../_generated/dataModel";

/** Per-run automation branch so each run can open a fresh PR. */
export function buildAutomationRunBranchName(
  automationId: Id<"automations">,
  runId: Id<"automationRuns">,
): string {
  return `${EVA_BRANCH_PREFIX}automation-${String(automationId)}-${String(runId)}`;
}

/** Project sandbox branch; v2+ after merge so the next cycle gets a new name. */
export function buildProjectBranchName(
  projectId: Id<"projects">,
  branchVersion?: number,
): string {
  const version = branchVersion ?? 1;
  if (version <= 1) {
    return `${EVA_BRANCH_PREFIX}project-${projectId}`;
  }
  return `${EVA_BRANCH_PREFIX}project-${projectId}-v${version}`;
}

/** A project's stored branch, else the builder name for its branch version. */
export function resolveProjectBranchName(
  projectId: Id<"projects">,
  project:
    | Pick<Doc<"projects">, "branchName" | "branchVersion">
    | null
    | undefined,
): string {
  return (
    project?.branchName ??
    buildProjectBranchName(projectId, project?.branchVersion)
  );
}

/** Session branch; also the default when a session has no stored branch. */
export function buildSessionBranchName(sessionId: Id<"sessions">): string {
  return `${EVA_BRANCH_PREFIX}session-${String(sessionId)}`;
}

/** Standalone (quick) task branch. */
export function buildTaskBranchName(taskId: Id<"agentTasks">): string {
  return `${EVA_BRANCH_PREFIX}task-${String(taskId)}`;
}

/**
 * The branch a task works and opens its PR on: its kept branch (a project
 * task converted from the old project branch, `agentTasks.branchName`), else
 * `eva/task-<id>`. Every reader of a task's branch asks here.
 */
export function taskBranchName(
  task: Pick<Doc<"agentTasks">, "_id" | "branchName">,
): string {
  return task.branchName ?? buildTaskBranchName(task._id);
}

/**
 * The branch a reopened task moves to once its PR merged: `eva/task-<id>-2`,
 * then `-3` and on. A new name, so the next PR starts fresh from the base.
 */
export function nextTaskBranchName(
  task: Pick<Doc<"agentTasks">, "_id" | "branchName">,
): string {
  const base = buildTaskBranchName(task._id);
  const match = new RegExp(`^${base}-(\\d+)$`).exec(taskBranchName(task));
  const version = match ? Number(match[1]) + 1 : 2;
  return `${base}-${version}`;
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
  return slug || "untitled";
}

/** Test-generation branch for a doc, named from its title. */
export function buildTestGenBranchName(docTitle: string): string {
  return `${EVA_BRANCH_PREFIX}tests-doc-${slugify(docTitle)}`;
}
