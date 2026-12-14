import type { Doc } from "../_generated/dataModel";

/**
 * A task's kanban status (`agentTasks.status`):
 *
 *   draft ──activate──▶ todo
 *   todo ──turnOpened──▶ in_progress
 *   any but draft ──runStart──▶ in_progress   (Run, scheduler, answer, reopen)
 *   in_progress ──turnClosed──▶ business_review (ok) | todo
 *   in_progress ──runDropped──▶ todo          (queued Run gone, no turn)
 *   open ──prSettled──▶ done (merged) | cancelled
 *   todo ──withdraw──▶ cancelled              (merged into a task, schedule cancelled)
 *   any but draft ──pick──▶ any but draft     (a person's picker or board)
 *
 * Pure: `transitionTaskStatus` (`status.ts`) applies a move and owns its side
 * effects. Every status write goes through it.
 */
export type TaskStatus = Doc<"agentTasks">["status"];

export type TaskStatusEvent =
  | { type: "pick"; to: TaskStatus }
  | { type: "activate" }
  | { type: "runStart" }
  | { type: "turnOpened" }
  | { type: "turnClosed"; ok: boolean }
  | { type: "runDropped" }
  | { type: "prSettled"; merged: boolean }
  | { type: "withdraw" };

export type TaskStatusTransition =
  | { ok: true; next: TaskStatus }
  | { ok: false; reason: string };

const reject = (reason: string): TaskStatusTransition => ({ ok: false, reason });
const to = (next: TaskStatus): TaskStatusTransition => ({ ok: true, next });

function isOpen(status: TaskStatus): boolean {
  return (
    status === "todo" ||
    status === "in_progress" ||
    status === "code_review" ||
    status === "business_review"
  );
}

/** The transition table. `next` equal to `current` is an allowed no-op. */
export function nextTaskStatus(
  current: TaskStatus,
  event: TaskStatusEvent,
): TaskStatusTransition {
  switch (event.type) {
    case "activate":
      return current === "draft" ? to("todo") : reject("Task is not a draft");
    case "pick":
      if (current === "draft") return reject("Save the draft first");
      if (event.to === "draft") return reject("A task cannot go back to draft");
      return to(event.to);
    case "runStart":
      return current === "draft"
        ? reject("Cannot execute a draft task")
        : to("in_progress");
    case "turnOpened":
      return current === "todo" ? to("in_progress") : reject("Task is not To Do");
    case "turnClosed":
      if (current !== "in_progress") return reject("Task is not In Progress");
      return to(event.ok ? "business_review" : "todo");
    case "runDropped":
      return current === "in_progress"
        ? to("todo")
        : reject("Task is not In Progress");
    case "prSettled":
      if (!isOpen(current)) return reject("Task is not open");
      return to(event.merged ? "done" : "cancelled");
    case "withdraw":
      return current === "todo" ? to("cancelled") : reject("Task is not To Do");
  }
}
