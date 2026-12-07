import type { NeedsYouReason } from "./projectStatus";
import type { TaskReviewState } from "./taskReview";
import { ownerLabel } from "./chatSourceLabel";

/** The Needs you groups, in their on-screen order. */
export const NEEDS_YOU_GROUPS = [
  "question",
  "review",
  "failed",
] as const;
export type NeedsYouGroup = (typeof NEEDS_YOU_GROUPS)[number];

export const NEEDS_YOU_GROUP_LABELS: Record<NeedsYouGroup, string> = {
  question: "Questions",
  review: "To review",
  failed: "Failed",
};

/** Where a row comes from: its chip says so. */
export type NeedsYouSource = "project" | "quick_task" | "session";

/** A project child task's Needs you reason, as an Inbox group. The rest stay on the project. */
export function needsYouGroupForProjectTask(
  reason: NeedsYouReason | undefined,
): NeedsYouGroup | undefined {
  switch (reason) {
    case "question":
      return "question";
    case "review":
      return "review";
    case "failed":
      return "failed";
    default:
      return undefined;
  }
}

const QUICK_TASK_REVIEW_STATUSES: ReadonlySet<string> = new Set([
  "code_review",
  "business_review",
]);

/**
 * A quick task's Inbox group for its maker: changes were requested on it, its
 * open (not draft) PR waits for review (not while a named reviewer has it),
 * or its last run failed and nothing restarts it.
 */
export function needsYouGroupForQuickTask(task: {
  status: string;
  prState?: string;
  lastRunFailed: boolean;
  review?: { state: TaskReviewState };
}): NeedsYouGroup | undefined {
  const inReviewStatus = QUICK_TASK_REVIEW_STATUSES.has(task.status);
  if (task.review?.state === "requested" && inReviewStatus) return undefined;
  if (task.review?.state === "changes_requested" && task.status === "in_progress") {
    return "review";
  }
  if (task.review?.state === "approved" && inReviewStatus) return "review";
  if (task.prState === "open" && inReviewStatus) {
    return "review";
  }
  if (task.status === "todo" && task.lastRunFailed) return "failed";
  return undefined;
}

/** A quick task's Inbox group for its named reviewer: the review asked of them. */
export function needsYouGroupForQuickTaskReviewer(task: {
  status: string;
  review?: { state: TaskReviewState };
}): NeedsYouGroup | undefined {
  return task.review?.state === "requested" && QUICK_TASK_REVIEW_STATUSES.has(task.status)
    ? "review"
    : undefined;
}

/** A standalone session's Inbox group: its open (not draft) PR waits for review. */
export function needsYouGroupForSession(session: {
  prState?: string;
}): NeedsYouGroup | undefined {
  return session.prState === "open" ? "review" : undefined;
}

/** The chip on a row: "Project · Checkout v2", "Quick task" or "Session". */
export function needsYouSourceLabel(row: {
  source: NeedsYouSource;
  projectTitle?: string;
}): string {
  if (row.source === "project") {
    return row.projectTitle ? `Project · ${row.projectTitle}` : "Project";
  }
  return ownerLabel(row.source);
}

/**
 * Rows by group, in group order, newest first inside a group. Empty groups
 * are left out.
 */
export function groupNeedsYou<Row extends { group: NeedsYouGroup; at: number }>(
  rows: readonly Row[],
): Array<{ group: NeedsYouGroup; label: string; rows: Row[] }> {
  return NEEDS_YOU_GROUPS.flatMap((group) => {
    const inGroup = rows
      .filter((row) => row.group === group)
      .sort((a, b) => b.at - a.at);
    return inGroup.length > 0
      ? [{ group, label: NEEDS_YOU_GROUP_LABELS[group], rows: inGroup }]
      : [];
  });
}
