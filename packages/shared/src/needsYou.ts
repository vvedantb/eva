import type { NeedsYouReason } from "./projectStatus";
import { ownerLabel } from "./chatSourceLabel";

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

export type NeedsYouSource = "project" | "quick_task" | "session";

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

export function needsYouGroupForQuickTask(task: {
  status: string;
  prState?: string;
  lastRunFailed: boolean;
}): NeedsYouGroup | undefined {
  if (task.prState === "open" && QUICK_TASK_REVIEW_STATUSES.has(task.status)) {
    return "review";
  }
  if (task.status === "todo" && task.lastRunFailed) return "failed";
  return undefined;
}

export function needsYouGroupForSession(session: {
  prState?: string;
}): NeedsYouGroup | undefined {
  return session.prState === "open" ? "review" : undefined;
}

export function needsYouSourceLabel(row: {
  source: NeedsYouSource;
  projectTitle?: string;
}): string {
  if (row.source === "project") {
    return row.projectTitle ? `Project · ${row.projectTitle}` : "Project";
  }
  return ownerLabel(row.source);
}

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
