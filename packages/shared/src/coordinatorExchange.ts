import type { Doc } from "@eva/backend";
import {
  systemLines,
  type FoldableChatRow,
  type ViewedMessageSender,
} from "./teammateMessages";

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

/** The sender row of one message in a coordinator ↔ task exchange: Eva, or the task ("#12 Fix login"). */
export function coordinatorExchangeSender(
  direction: CoordinatorLink["direction"],
  task: CoordinatorExchangeTask,
): ViewedMessageSender {
  return direction === "to_task"
    ? { kind: "eva" }
    : { kind: "task", label: coordinatorExchangeTaskLabel(task) };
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

/**
 * Whether each task's captures under these rows need a link naming the task.
 * Not when the rows show as one line: that line already names the task, and
 * a second copy of the title under it is noise.
 */
export function forwardedMediaNamesTask(
  rows: ReadonlyArray<FoldableChatRow>,
): boolean {
  return systemLines(rows).length > 1;
}
