import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";
import type { Doc, Id } from "../_generated/dataModel";

export function buildAutomationRunBranchName(
  automationId: Id<"automations">,
  runId: Id<"automationRuns">,
): string {
  return `${EVA_BRANCH_PREFIX}automation-${String(automationId)}-${String(runId)}`;
}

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

export function buildSessionBranchName(sessionId: Id<"sessions">): string {
  return `${EVA_BRANCH_PREFIX}session-${String(sessionId)}`;
}

export function buildTaskBranchName(taskId: Id<"agentTasks">): string {
  return `${EVA_BRANCH_PREFIX}task-${String(taskId)}`;
}

export function taskBranchName(
  task: Pick<Doc<"agentTasks">, "_id" | "branchName">,
): string {
  return task.branchName ?? buildTaskBranchName(task._id);
}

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

export function buildTestGenBranchName(docTitle: string): string {
  return `${EVA_BRANCH_PREFIX}tests-doc-${slugify(docTitle)}`;
}
