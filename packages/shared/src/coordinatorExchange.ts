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
