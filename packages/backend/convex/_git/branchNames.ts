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

/** Old shape until tasksIntoSessions runs: the branch an unmigrated project task ran on (`eva/task-<id>`). */
export function buildTaskBranchName(taskId: Id<"agentTasks">): string {
  return `${EVA_BRANCH_PREFIX}task-${String(taskId)}`;
}

type BranchSession = Pick<Doc<"sessions">, "_id" | "branchName">;

/** The branch a work session runs on. */
export function taskBranchName(session: BranchSession): string {
  return session.branchName ?? buildSessionBranchName(session._id);
}

const VERSIONED_OWNER_BRANCH = /^(.*-(?:session|task)-[^-]+)-(\d+)$/;

/** The next branch for a work session that reopens after its PR merged: `<branch>-2`, then `-3`. */
export function nextTaskBranchName(session: BranchSession): string {
  const current = taskBranchName(session);
  const match = VERSIONED_OWNER_BRANCH.exec(current);
  return match ? `${match[1]}-${Number(match[2]) + 1}` : `${current}-2`;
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
