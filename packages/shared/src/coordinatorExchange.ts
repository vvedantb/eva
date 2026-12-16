import type { Doc } from "@eva/backend";
import type { ViewedMessageSender } from "./teammateMessages";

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

/** The sender row of one message in a coordinator ↔ task exchange: Eva, or the task ("#12 Fix login"). */
export function coordinatorExchangeSender(
  direction: CoordinatorLink["direction"],
  task: CoordinatorExchangeTask,
): ViewedMessageSender {
  return direction === "to_task"
    ? { kind: "eva" }
    : { kind: "task", label: coordinatorExchangeTaskLabel(task) };
}

/** Whether the line under a linked message shows the Eva avatar. */
export function coordinatorLineShowsEva(
  direction: CoordinatorLink["direction"],
): boolean {
  return direction === "to_task";
}

export const MESSAGED_LABEL = "Messaged";

/** "Messaged #20 Fix login": the line of one coordinator send to a task. */
export function messagedLineLabel(task: CoordinatorExchangeTask): string {
  return `${MESSAGED_LABEL} ${coordinatorExchangeTaskLabel(task)}`;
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
