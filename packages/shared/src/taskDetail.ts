import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { PRIORITY_LABELS, TASK_STATUS_LABELS, type TaskStatus } from "./taskMeta";

export type TaskActivityEvent = FunctionReturnType<typeof api.taskActivity.listByTask>[number];
type UserNameFields = {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
};
type TaskUser = UserNameFields & { _id: Id<"users"> };

const TASK_TEXT_EDITABLE_STATUSES: TaskStatus[] = ["draft", "todo", "business_review"];

export function canEditTaskText(status: TaskStatus | undefined, hasActiveRun: boolean): boolean {
  if (hasActiveRun) return false;
  return TASK_TEXT_EDITABLE_STATUSES.some((s) => s === status);
}

/** Why the title or description is read-only right now. */
export function taskTextLockReason(hasActiveRun: boolean, field: "Title" | "Description"): string {
  return hasActiveRun
    ? `${field} can't be edited while the agent is running`
    : `${field} can only be edited in To Do or Business Review`;
}

export function getUserDisplayName(user: UserNameFields): string {
  if (user.fullName?.trim()) return user.fullName.trim();
  const parts = [user.firstName, user.lastName].filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  if (parts.length > 0) return parts.join(" ");
  if (user.email?.trim()) return user.email.trim();
  return "Unnamed User";
}

export type TaskTimelineItem =
  | { kind: "created"; timestamp: number }
  | { kind: "taskActivity"; timestamp: number; activity: TaskActivityEvent };

/**
 * The task's timeline, oldest first: its creation and field changes. Agent
 * runs and discussion are not here; they live in the sandbox chat.
 */
export function buildTaskTimeline(options: {
  createdAt: number | undefined;
  activity: TaskActivityEvent[] | undefined;
}): TaskTimelineItem[] {
  const items: TaskTimelineItem[] = [];
  if (options.createdAt !== undefined) items.push({ kind: "created", timestamp: options.createdAt });
  for (const activity of options.activity ?? []) items.push({ kind: "taskActivity", timestamp: activity.createdAt, activity });
  return items.sort((a, b) => a.timestamp - b.timestamp);
}

const FIELD_LABELS: Record<TaskActivityEvent["field"], string> = {
  status: "status",
  assignee: "assignee",
  project: "project",
  priority: "priority",
  title: "title",
  description: "description",
  tags: "tags",
  model: "model",
  baseBranch: "base branch",
  pr: "PR",
};

const STATUS_LABEL_BY_VALUE = new Map<string, string>(Object.entries(TASK_STATUS_LABELS));
const PRIORITY_LABEL_BY_VALUE = new Map<string, string>(Object.entries(PRIORITY_LABELS));

function formatActivityValue(
  field: TaskActivityEvent["field"],
  value: string | undefined,
  users: readonly TaskUser[] | undefined,
): string {
  if (!value) return "none";
  switch (field) {
    case "status":
      return STATUS_LABEL_BY_VALUE.get(value) ?? value;
    case "priority":
      return PRIORITY_LABEL_BY_VALUE.get(value) ?? value;
    case "assignee":
      return users?.find((u) => u._id === value)?.fullName?.trim() || "Unknown";
    case "description":
      return value.length > 50 ? `${value.slice(0, 47)}...` : value;
    default:
      return value;
  }
}

/**
 * One activity row in words. A PR merge or close is a GitHub event, not a field
 * edit, so it reads as a sentence with no actor; a description change shows no
 * values.
 */
export type TaskActivityDescription =
  | { kind: "pr"; merged: boolean; movedTo: string }
  | {
      kind: "change";
      actor: TaskUser | undefined;
      actorName: string;
      fieldLabel: string;
      values: { from: string; to: string } | null;
    };

export function describeTaskActivity(
  event: TaskActivityEvent,
  users: readonly TaskUser[] | undefined,
): TaskActivityDescription {
  if (event.field === "pr") {
    const merged = event.newValue === "merged";
    return { kind: "pr", merged, movedTo: merged ? "Done" : "Cancelled" };
  }
  const actor = event.userId ? users?.find((u) => u._id === event.userId) : undefined;
  return {
    kind: "change",
    actor,
    actorName: event.userId ? actor?.fullName?.trim() || "Someone" : "System",
    fieldLabel: FIELD_LABELS[event.field],
    values:
      event.field === "description"
        ? null
        : {
            from: formatActivityValue(event.field, event.oldValue, users),
            to: formatActivityValue(event.field, event.newValue, users),
          },
  };
}
