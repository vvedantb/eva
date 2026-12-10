import type { Doc } from "@eva/backend";
import { isQuietReply, PROJECT_UPDATE_LABEL } from "./teammateMessages";

/** The stamp on a message between a project's coordinator and one task. */
export type CoordinatorLink = NonNullable<Doc<"messages">["coordinatorLink"]>;

/** The task a coordinator exchange is with. */
export interface CoordinatorExchangeTask {
  taskNumber?: number;
  title: string;
}

export const COORDINATOR_SENDER_NAME = "Eva coordinator";

/** "#12 Fix login", or the title alone for a task without a number. */
export function coordinatorExchangeTaskLabel(
  task: CoordinatorExchangeTask,
): string {
  return task.taskNumber !== undefined
    ? `#${task.taskNumber} ${task.title}`
    : task.title;
}

/**
 * Who sent a linked message: the coordinator, or the task. Undefined while
 * the task is still loading.
 */
export function coordinatorMessageSender(
  direction: CoordinatorLink["direction"],
  task: CoordinatorExchangeTask | null | undefined,
): string | undefined {
  if (direction === "to_task") return COORDINATOR_SENDER_NAME;
  return task ? coordinatorExchangeTaskLabel(task) : undefined;
}

/** Whether the line under a linked message shows the Eva avatar. */
export function coordinatorLineShowsEva(
  direction: CoordinatorLink["direction"],
): boolean {
  return direction === "to_task";
}

/** The fields of a chat row that place it on a grouped system line. */
export interface SystemLineRow {
  role: string;
  sentToTask?: { taskId: string };
  coordinatorLink?: { direction: string; taskId: string };
  systemSender?: { kind: string };
  quietReply?: boolean;
}

/**
 * - `toTasks`: only copies of the coordinator's sends to its tasks ("Messaged").
 * - `updates`: a run with any task report, question or wake-up turn. It also
 *   holds the sends and wake-ups next to them, so one row stands for the run.
 */
export type SystemLineKind = "toTasks" | "updates";

/** One grouped line: a run of rows of one kind, oldest first. */
export interface SystemLineGroup<TMessage> {
  kind: SystemLineKind;
  messages: TMessage[];
}

/**
 * What a grouped row is: a send to a task, a report from one, a wake-up turn,
 * or the coordinator's quiet reply to a wake-up (`isQuietReply`).
 */
export type SystemLineRowKind =
  | "toTask"
  | "fromTask"
  | "projectUpdate"
  | "quietReply";

export function systemLineRowKind(
  row: SystemLineRow,
): SystemLineRowKind | undefined {
  if (isQuietReply(row)) return "quietReply";
  if (row.role !== "user") return undefined;
  if (row.sentToTask !== undefined) return "toTask";
  if (row.coordinatorLink?.direction === "to_coordinator") return "fromTask";
  if (row.systemSender?.kind === "projectUpdate") return "projectUpdate";
  return undefined;
}

/**
 * Runs of consecutive rows that show as one grouped line, whatever their
 * mix of sends, reports and wake-ups. A divider above a row (`breaksBefore`:
 * a new day, the "NEW" line) ends the run. A run of sends is a line even
 * alone, and so is a run with a quiet reply (it never shows as a full
 * message); any other run needs two or more rows, else the row keeps its own
 * line.
 *
 * The last row of a run shows the line (`byLastId`); the others are `hidden`.
 * The last row is the one a split transcript (older turns not loaded yet)
 * always has. A divider of the run sits on its first row: show it with the line.
 */
export function findSystemLineGroups<
  TId extends string,
  TMessage extends SystemLineRow & { _id: TId },
>(
  messages: ReadonlyArray<TMessage>,
  options: { breaksBefore: ReadonlySet<TId> },
): { byLastId: Map<TId, SystemLineGroup<TMessage>>; hidden: Set<TId> } {
  const byLastId = new Map<TId, SystemLineGroup<TMessage>>();
  const hidden = new Set<TId>();
  let run: TMessage[] = [];
  const close = () => {
    const last = run[run.length - 1];
    if (last) {
      const onlySends = run.every(
        (message) => systemLineRowKind(message) === "toTask",
      );
      const quiet = run.some(
        (message) => systemLineRowKind(message) === "quietReply",
      );
      if (onlySends || quiet || run.length > 1) {
        byLastId.set(last._id, {
          kind: onlySends ? "toTasks" : "updates",
          messages: run,
        });
        for (const message of run) {
          if (message._id !== last._id) hidden.add(message._id);
        }
      }
    }
    run = [];
  };
  for (const message of messages) {
    if (options.breaksBefore.has(message._id)) close();
    if (systemLineRowKind(message) === undefined) {
      close();
      continue;
    }
    run.push(message);
  }
  close();
  return { byLastId, hidden };
}

interface SystemLineTaskRef<TTaskId extends string> {
  sentToTask?: { taskId: TTaskId };
  coordinatorLink?: { taskId: TTaskId };
}

/** The task a grouped row names; undefined for the wake-up turn. */
export function systemLineTaskId<TTaskId extends string>(
  row: SystemLineTaskRef<TTaskId>,
): TTaskId | undefined {
  return row.sentToTask?.taskId ?? row.coordinatorLink?.taskId;
}

/** Each task a grouped line names, once, in the order of its rows. */
export function systemLineTaskIds<TTaskId extends string>(
  rows: ReadonlyArray<SystemLineTaskRef<TTaskId>>,
): TTaskId[] {
  const ids = rows.flatMap((row) => {
    const taskId = systemLineTaskId(row);
    return taskId === undefined ? [] : [taskId];
  });
  return [...new Set(ids)];
}

const NAMED_TASK_LIMIT = 3;

/**
 * "#20 Fix login" for one task; "#20, #22" for a few, "4 tasks" past the
 * limit. A task without a number shows its title.
 */
export function taskRefsLabel(
  tasks: ReadonlyArray<CoordinatorExchangeTask>,
): string {
  const [only] = tasks;
  if (tasks.length === 1 && only) return coordinatorExchangeTaskLabel(only);
  if (tasks.length > NAMED_TASK_LIMIT) return `${tasks.length} tasks`;
  return tasks
    .map((task) =>
      task.taskNumber !== undefined ? `#${task.taskNumber}` : task.title,
    )
    .join(", ");
}

export const MESSAGED_LABEL = "Messaged";

function tasksOfRows(
  rows: ReadonlyArray<SystemLineRow & SystemLineTaskRef<string>>,
  tasks: ReadonlyArray<CoordinatorExchangeTask & { _id: string }>,
  kind: SystemLineRowKind,
) {
  const ids = new Set(
    rows.flatMap((row) => {
      const taskId = systemLineRowKind(row) === kind ? systemLineTaskId(row) : undefined;
      return taskId === undefined ? [] : [taskId];
    }),
  );
  return tasks.filter((task) => ids.has(task._id));
}

/**
 * The text of a grouped line. A run of sends reads "#20 Fix login" (the
 * "Messaged" word sits before it); a mixed run reads in full, for example
 * "Messaged #20 Fix login · Messages from #21 Add search · 2 project updates".
 * A quiet reply adds no part; a run of quiet replies alone (its wake-up row
 * cut off by a divider or by paging) reads "Project update".
 */
export function systemLineLabel(
  group: SystemLineGroup<SystemLineRow & SystemLineTaskRef<string>>,
  tasks: ReadonlyArray<CoordinatorExchangeTask & { _id: string }>,
): string {
  if (group.kind === "toTasks") return taskRefsLabel(tasks);
  const sent = tasksOfRows(group.messages, tasks, "toTask");
  const received = tasksOfRows(group.messages, tasks, "fromTask");
  const updates = group.messages.filter(
    (row) => systemLineRowKind(row) === "projectUpdate",
  ).length;
  const parts = [
    ...(sent.length > 0 ? [`${MESSAGED_LABEL} ${taskRefsLabel(sent)}`] : []),
    ...(received.length > 0 ? [`Messages from ${taskRefsLabel(received)}`] : []),
    ...(updates > 0
      ? [updates === 1 ? PROJECT_UPDATE_LABEL : `${updates} project updates`]
      : []),
  ];
  return parts.length > 0 ? parts.join(" · ") : PROJECT_UPDATE_LABEL;
}

export const SYSTEM_LINE_EXPAND_LABEL = "View";
export const SYSTEM_LINE_COLLAPSE_LABEL = "Hide";
export const OPEN_TASK_LABEL = "Open task";

/** A task's captures on one coordinator-chat row. */
export interface ForwardedTaskMedia<TMedia, TTaskId extends string> {
  messageId: string;
  taskId: TTaskId;
  media: TMedia[];
}

/**
 * The screenshots and recordings tasks shared on these coordinator-chat rows
 * (the same stored files as on the task's reply), in row order. A grouped
 * line shows them under itself, so they stay visible while the rows are
 * collapsed.
 */
export function forwardedTaskMedia<TMedia, TTaskId extends string>(
  rows: ReadonlyArray<{
    _id: string;
    coordinatorLink?: { direction: string; taskId: TTaskId };
    media?: TMedia[];
  }>,
): ForwardedTaskMedia<TMedia, TTaskId>[] {
  return rows.flatMap((row) =>
    row.coordinatorLink?.direction === "to_coordinator" &&
    row.media !== undefined &&
    row.media.length > 0
      ? [
          {
            messageId: row._id,
            taskId: row.coordinatorLink.taskId,
            media: row.media,
          },
        ]
      : [],
  );
}
