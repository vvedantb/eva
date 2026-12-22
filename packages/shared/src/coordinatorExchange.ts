import type { Doc } from "@eva/backend";
import {
  systemLines,
  type FoldableChatRow,
  type ViewedMessageSender,
} from "./teammateMessages";

export type CoordinatorLink = NonNullable<Doc<"messages">["coordinatorLink"]>;

export interface CoordinatorExchangeTask {
  numId?: number;
  title: string;
}

export const COORDINATOR_SENDER_NAME = "Eva coordinator";

export function coordinatorExchangeTaskLabel(
  task: CoordinatorExchangeTask,
): string {
  return task.numId !== undefined
    ? `#${task.numId} ${task.title}`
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

export interface ForwardedTaskMedia<TMedia, TSessionId extends string> {
  messageId: string;
  sessionId: TSessionId;
  media: TMedia[];
}

export function forwardedTaskMedia<TMedia, TSessionId extends string>(
  rows: ReadonlyArray<{
    _id: string;
    coordinatorLink?: { direction: string; sessionId?: TSessionId };
    media?: TMedia[];
  }>,
): ForwardedTaskMedia<TMedia, TSessionId>[] {
  const groups: ForwardedTaskMedia<TMedia, TSessionId>[] = [];
  for (const row of rows) {
    const sessionId = row.coordinatorLink?.sessionId;
    if (
      row.coordinatorLink?.direction !== "to_coordinator" ||
      sessionId === undefined ||
      row.media === undefined ||
      row.media.length === 0
    ) {
      continue;
    }
    const last = groups.at(-1);
    if (last?.sessionId === sessionId) {
      last.media = [...last.media, ...row.media];
    } else {
      groups.push({
        messageId: row._id,
        sessionId,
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
