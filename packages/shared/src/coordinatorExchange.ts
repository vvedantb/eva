import type { Doc } from "@eva/backend";
import {
  systemLines,
  type FoldableChatRow,
  type ViewedMessageSender,
} from "./teammateMessages";

export type CoordinatorLink = NonNullable<Doc<"messages">["coordinatorLink"]>;

export interface CoordinatorExchangeTask {
  taskNumber?: number;
  title: string;
}

export const COORDINATOR_SENDER_NAME = "Eva coordinator";

export function coordinatorExchangeTaskLabel(
  task: CoordinatorExchangeTask,
): string {
  return task.taskNumber !== undefined
    ? `#${task.taskNumber} ${task.title}`
    : task.title;
}

export function coordinatorExchangeSender(
  direction: CoordinatorLink["direction"],
  task: CoordinatorExchangeTask,
): ViewedMessageSender {
  return direction === "to_task"
    ? { kind: "eva" }
    : { kind: "task", label: coordinatorExchangeTaskLabel(task) };
}

export interface ForwardedTaskMedia<TMedia, TTaskId extends string> {
  messageId: string;
  taskId: TTaskId;
  media: TMedia[];
}

export function forwardedTaskMedia<TMedia, TTaskId extends string>(
  rows: ReadonlyArray<{
    _id: string;
    coordinatorLink?: { direction: string; taskId: TTaskId };
    media?: TMedia[];
  }>,
): ForwardedTaskMedia<TMedia, TTaskId>[] {
  const groups: ForwardedTaskMedia<TMedia, TTaskId>[] = [];
  for (const row of rows) {
    if (
      row.coordinatorLink?.direction !== "to_coordinator" ||
      row.media === undefined ||
      row.media.length === 0
    ) {
      continue;
    }
    const last = groups.at(-1);
    if (last?.taskId === row.coordinatorLink.taskId) {
      last.media = [...last.media, ...row.media];
    } else {
      groups.push({
        messageId: row._id,
        taskId: row.coordinatorLink.taskId,
        media: row.media,
      });
    }
  }
  return groups;
}

export function forwardedMediaNamesTask(
  rows: ReadonlyArray<FoldableChatRow>,
): boolean {
  return systemLines(rows).length > 1;
}
