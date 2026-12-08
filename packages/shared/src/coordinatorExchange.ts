import type { Doc } from "@eva/backend";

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
}

/**
 * - `toTasks`: copies of the coordinator's sends to its tasks ("Messaged").
 * - `fromTasks`: task reports and questions in the coordinator chat, with the
 *   wake-up turn they cause ("Messages from").
 */
export type SystemLineKind = "toTasks" | "fromTasks";

/** One grouped line: a run of rows of one kind, oldest first. */
export interface SystemLineGroup<TMessage> {
  kind: SystemLineKind;
  messages: TMessage[];
}

function systemLineKind(row: SystemLineRow): SystemLineKind | undefined {
  if (row.role !== "user") return undefined;
  if (row.sentToTask !== undefined) return "toTasks";
  if (
    row.coordinatorLink?.direction === "to_coordinator" ||
    row.systemSender?.kind === "projectUpdate"
  ) {
    return "fromTasks";
  }
  return undefined;
}

/**
 * Runs of consecutive rows that show as one grouped line. A divider above a
 * row (`breaksBefore`: a new day, the "NEW" line) ends the run. Every "Messaged"
 * row is on a line, even alone; "Messages from" needs two or more rows, else
 * the row keeps its own line.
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
  let run: SystemLineGroup<TMessage> | undefined;
  const close = () => {
    if (!run) return;
    const last = run.messages[run.messages.length - 1];
    if (last && (run.kind === "toTasks" || run.messages.length > 1)) {
      byLastId.set(last._id, run);
      for (const message of run.messages) {
        if (message._id !== last._id) hidden.add(message._id);
      }
    }
    run = undefined;
  };
  for (const message of messages) {
    const kind = systemLineKind(message);
    if (
      run === undefined ||
      kind !== run.kind ||
      options.breaksBefore.has(message._id)
    ) {
      close();
    }
    if (kind === undefined) continue;
    if (run === undefined) run = { kind, messages: [] };
    run.messages.push(message);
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

/** "#20, #22", or "4 tasks" past the limit. A task without a number shows its title. */
export function taskRefsLabel(
  tasks: ReadonlyArray<CoordinatorExchangeTask>,
): string {
  if (tasks.length > NAMED_TASK_LIMIT) return `${tasks.length} tasks`;
  return tasks
    .map((task) =>
      task.taskNumber !== undefined ? `#${task.taskNumber}` : task.title,
    )
    .join(", ");
}

export const MESSAGED_LABEL = "Messaged";

/** The text of a grouped line, after its avatars ("Messaged" only before them). */
export function systemLineLabel(
  kind: SystemLineKind,
  tasks: ReadonlyArray<CoordinatorExchangeTask>,
): string {
  if (kind === "toTasks") return taskRefsLabel(tasks);
  return tasks.length === 0
    ? "Project updates"
    : `Messages from ${taskRefsLabel(tasks)}`;
}

export const SYSTEM_LINE_EXPAND_LABEL = "View";
export const SYSTEM_LINE_COLLAPSE_LABEL = "Hide";
export const OPEN_TASK_LABEL = "Open task";

/** The text on a task's avatar chip: its number, or the title's first letter. */
export function taskChipText(task: CoordinatorExchangeTask): string {
  return task.taskNumber !== undefined
    ? String(task.taskNumber)
    : (task.title.trim()[0] ?? "?").toUpperCase();
}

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
