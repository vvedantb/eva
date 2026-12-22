import type { api, Doc } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";

export type TaskStatus = NonNullable<Doc<"sessions">["workStatus"]>;

export type DisplayTaskStatus = Exclude<TaskStatus, "draft">;

export const TASK_STATUSES: DisplayTaskStatus[] = [
  "todo",
  "in_progress",
  "business_review",
  "code_review",
  "done",
  "cancelled",
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  draft: "Draft",
  todo: "To Do",
  in_progress: "In Progress",
  code_review: "Code Review",
  business_review: "Business Review",
  done: "Merged",
  cancelled: "Cancelled",
};

export function statusWorkflowOrder(status: TaskStatus): number {
  const index = TASK_STATUSES.findIndex((s) => s === status);
  return index === -1 ? TASK_STATUSES.length : index;
}

export function groupByTaskStatus<T extends { workStatus: TaskStatus }>(
  tasks: readonly T[],
): Array<{ status: DisplayTaskStatus; tasks: T[] }> {
  return TASK_STATUSES.map((status) => ({
    status,
    tasks: tasks.filter((task) => task.workStatus === status),
  }));
}

export function formatEntityNumLabel(options: {
  numId?: number;
  projectNumId?: number;
}): string | null {
  const { numId, projectNumId } = options;
  if (numId === undefined) return null;
  return projectNumId !== undefined ? `#${projectNumId}/${numId}` : `#${numId}`;
}

export type Priority = NonNullable<Doc<"sessions">["priority"]>;

export const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low"];

export const PRIORITY_LABELS: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

const PRIORITY_RANK: Record<Priority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function priorityCompare(
  a: Priority | undefined,
  b: Priority | undefined,
): number {
  const ra = a === undefined ? 0 : PRIORITY_RANK[a];
  const rb = b === undefined ? 0 : PRIORITY_RANK[b];
  return ra - rb;
}

/** A piece of work as `sessions.getWork` returns it: a session row with its work record. */
export type WorkSession = NonNullable<FunctionReturnType<typeof api.sessions.getWork>>;
