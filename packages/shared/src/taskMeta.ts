import type { api, Doc } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";

const DAY_MS = 86_400_000;

export const WORK_STATUSES = ["draft", "todo", "in_progress", "done"] as const;

/** The stored status of a piece of work. */
export type TaskStatus = (typeof WORK_STATUSES)[number];

/** The statuses a person can pick. */
export const TASK_STATUSES = ["todo", "in_progress", "done"] as const satisfies readonly TaskStatus[];
export type PickableTaskStatus = (typeof TASK_STATUSES)[number];

/** The Board's columns. In Review is worked out, never stored (`boardColumn`). */
export const BOARD_COLUMNS = ["todo", "in_progress", "in_review", "done"] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  draft: "Draft",
  todo: "To Do",
  in_progress: "In Progress",
  done: "Done",
};

export const BOARD_COLUMN_LABELS: Record<BoardColumn, string> = {
  todo: TASK_STATUS_LABELS.todo,
  in_progress: TASK_STATUS_LABELS.in_progress,
  in_review: "In Review",
  done: TASK_STATUS_LABELS.done,
};

/** The people a piece of work waits on, oldest ask first. */
export type WorkReview = NonNullable<Doc<"sessions">["review"]>;

/** One entry per person, at their oldest ask; undefined when no one is waited on. */
export function reviewFromAsks(asks: Iterable<WorkReview["waitingOn"][number]>): WorkReview | undefined {
  const waitingOn: WorkReview["waitingOn"] = [];
  for (const ask of [...asks].sort((a, b) => a.askedAt - b.askedAt)) {
    if (!waitingOn.some((row) => row.userId === ask.userId)) waitingOn.push(ask);
  }
  const first = waitingOn[0];
  return first === undefined ? undefined : { askedAt: first.askedAt, waitingOn };
}

type BoardColumnFacts = { workStatus: TaskStatus; review?: WorkReview };

/** The one rule for a piece of work's column: Done, else In Review while a mentioned person owes a reply, else its status. */
export function boardColumn(work: BoardColumnFacts): BoardColumn {
  if (work.workStatus === "done") return "done";
  if (work.review !== undefined) return "in_review";
  return work.workStatus === "draft" ? "todo" : work.workStatus;
}

/** What a status control or badge shows: the Board column, with drafts kept apart from To do. */
export type DisplayStatus = TaskStatus | "in_review";

export const DISPLAY_STATUS_LABELS: Record<DisplayStatus, string> = {
  ...TASK_STATUS_LABELS,
  in_review: BOARD_COLUMN_LABELS.in_review,
};

export function displayStatus(work: BoardColumnFacts): DisplayStatus {
  return work.workStatus === "draft" ? "draft" : boardColumn(work);
}

/** The status a card gets when it is dropped on a column, or null for In Review: only a mention puts work there. */
export function statusForColumn(column: BoardColumn): PickableTaskStatus | null {
  return column === "in_review" ? null : column;
}

export function columnOrder(work: BoardColumnFacts): number {
  return BOARD_COLUMNS.indexOf(boardColumn(work));
}

/** Rows by Board column, in Board order; every column is present. */
export function groupByBoardColumn<T extends BoardColumnFacts>(
  rows: readonly T[],
): Array<{ column: BoardColumn; rows: T[] }> {
  return BOARD_COLUMNS.map((column) => ({
    column,
    rows: rows.filter((row) => boardColumn(row) === column),
  }));
}

export type ReviewGroup<T> = {
  userId: string;
  oldestAskedAt: number;
  rows: T[];
};

/**
 * In Review rows by the person each waits on. A row that waits on several
 * people shows once, under the person asked first. `viewerId`'s group leads;
 * then, and inside a group, the longest wait comes first.
 */
export function groupByReviewer<T extends { review?: WorkReview }>(
  rows: readonly T[],
  viewerId: string | undefined,
): ReviewGroup<T>[] {
  const waiting = rows
    .flatMap((row) => {
      const holder = row.review?.waitingOn[0];
      return holder === undefined ? [] : [{ row, holder }];
    })
    .sort((a, b) => a.holder.askedAt - b.holder.askedAt);
  const groups = new Map<string, ReviewGroup<T>>();
  for (const { row, holder } of waiting) {
    const group = groups.get(holder.userId);
    if (group) group.rows.push(row);
    else groups.set(holder.userId, { userId: holder.userId, oldestAskedAt: holder.askedAt, rows: [row] });
  }
  return [...groups.values()].sort(
    (a, b) => Number(b.userId === viewerId) - Number(a.userId === viewerId),
  );
}

/** The ask a piece of work holds for `userId`, or undefined. */
export function reviewAskFor(review: WorkReview | undefined, userId: string | undefined) {
  return review?.waitingOn.find((ask) => ask.userId === userId);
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

/** What the "needs you" mark on a row means: a person's open ask to the viewer, else Eva's question. */
export function needsYouHint(
  review: WorkReview | undefined,
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
): string {
  const ask = reviewAskFor(review, viewerId);
  if (ask === undefined) return "Eva asked you a question";
  const name = ask.askedBy === undefined ? undefined : nameOf(ask.askedBy);
  return name === undefined ? "A teammate asked you" : `${name} asked you`;
}

/** An In Review group's title, and how long its oldest ask has waited. */
export function reviewGroupLabel(
  group: ReviewGroup<unknown>,
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
  now: number,
): { title: string; oldest: string } {
  const days = Math.floor((now - group.oldestAskedAt) / DAY_MS);
  return {
    title:
      group.userId === viewerId
        ? "Waiting on you"
        : `Waiting on ${nameOf(group.userId) ?? "a teammate"}`,
    oldest: days < 1 ? "today" : `oldest ${days}d`,
  };
}

/** A piece of work as `sessions.getWork` returns it: a session row with its work record. */
export type WorkSession = NonNullable<FunctionReturnType<typeof api.sessions.getWork>>;
