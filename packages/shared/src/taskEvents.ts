import { api } from "@eva/backend";
import { useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { chatRowShownAt, type ShownAtRow } from "./chatRows";
import { PRIORITY_LABELS, TASK_STATUS_LABELS } from "./taskMeta";

/** One task event line of a chat (`messages.listTaskEvents`). */
export type TaskEventRow = FunctionReturnType<typeof api.messages.listTaskEvents>[number];

type TaskEventParentId = FunctionArgs<typeof api.messages.listTaskEvents>["parentId"];

/** A chat's task event lines, oldest first. Undefined while loading. */
export function useTaskEvents(parentId: TaskEventParentId | undefined): TaskEventRow[] | undefined {
  return useQuery(api.messages.listTaskEvents, parentId === undefined ? "skip" : { parentId });
}

/**
 * Where `placeTaskEvents` puts a chat's event lines: `leading` above the
 * first row, `afterRow` under each row (by id), and `breaksBefore` the rows
 * right under a line, where a bubble run ends (`findBubbleGroups`).
 */
export type TaskEventPlacement<TEvent> = {
  leading: TEvent[];
  afterRow: Map<string, TEvent[]>;
  breaksBefore: Set<string>;
};

/**
 * Where each task event line shows among the transcript rows on screen, by
 * its `timestamp`: under the last row shown at or before it
 * (`chatRowShownAt`), or above the first row. A line older than every loaded row shows only when nothing older
 * is left to load (`hasOlder === false`), so it never sits above history that
 * is still to come. Rows keep their own order; lines never move them. Rows come in transcript
 * order (`orderChatRows`), events oldest first (`listTaskEvents`).
 */
export function placeTaskEvents<
  TRow extends { _id: string } & ShownAtRow,
  TEvent extends { timestamp: number },
>(
  rows: ReadonlyArray<TRow>,
  events: ReadonlyArray<TEvent>,
  hasOlder: boolean | undefined,
): TaskEventPlacement<TEvent> {
  const leading: TEvent[] = [];
  const afterRow = new Map<string, TEvent[]>();
  const breaksBefore = new Set<string>();
  let next = 0;
  let anchor: TRow | undefined;
  for (const event of events) {
    for (let row = rows[next]; row !== undefined && chatRowShownAt(row) <= event.timestamp; row = rows[next]) {
      anchor = row;
      next += 1;
    }
    const below = rows[next];
    if (anchor === undefined) {
      if (hasOlder !== false) continue;
      leading.push(event);
    } else {
      const placed = afterRow.get(anchor._id);
      if (placed) placed.push(event);
      else afterRow.set(anchor._id, [event]);
    }
    if (below) breaksBefore.add(below._id);
  }
  return { leading, afterRow, breaksBefore };
}

const FIELD_LABELS: Record<TaskEventRow["field"], string> = {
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
const VALUE_MAX = 50;

function formatValue(field: TaskEventRow["field"], value: string | undefined): string {
  if (!value) return "none";
  if (field === "status") return STATUS_LABEL_BY_VALUE.get(value) ?? value;
  if (field === "priority") return PRIORITY_LABEL_BY_VALUE.get(value) ?? value;
  return value.length > VALUE_MAX ? `${value.slice(0, VALUE_MAX - 1)}…` : value;
}

/**
 * One event line in words, in parts so each app can weight them:
 * "Vedant changed status To do → In progress", "Vedant changed description"
 * (no values), or "PR merged → Done" (a GitHub result, no actor).
 */
export type TaskEventDescription = {
  actor: string | undefined;
  action: string;
  from: string | undefined;
  to: string | undefined;
};

/** The words of one event line (`TaskEventDescription`). */
export function describeTaskEvent(event: TaskEventRow): TaskEventDescription {
  if (event.field === "pr") {
    const merged = event.newValue === "merged";
    return {
      actor: undefined,
      action: merged ? "PR merged" : "PR closed",
      from: undefined,
      to: TASK_STATUS_LABELS[merged ? "done" : "cancelled"],
    };
  }
  const action = `changed ${FIELD_LABELS[event.field]}`;
  const actor = event.actorName ?? "Someone";
  if (event.field === "description") return { actor, action, from: undefined, to: undefined };
  return {
    actor,
    action,
    from: formatValue(event.field, event.oldValue),
    to: formatValue(event.field, event.newValue),
  };
}

/** "3 changes": the text of a folded run of event lines. */
export function taskEventFoldLabel(count: number): string {
  return `${count} changes`;
}
