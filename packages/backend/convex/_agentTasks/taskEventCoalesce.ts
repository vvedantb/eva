/** Collapse rapid same-field edits by one person into one event line. */
export const TASK_EVENT_COALESCE_MS = 5 * 60 * 1000;

/** The fields of an existing event line that decide whether it merges. */
export type TaskEventCoalesceCandidate = {
  field: string;
  actorId: string | undefined;
  at: number;
};

/** True when `existing` is the same actor+field and still inside the coalesce window. */
export function shouldCoalesceTaskEvent(
  existing: TaskEventCoalesceCandidate,
  next: { field: string; actorId: string | undefined; now: number },
): boolean {
  if (existing.field !== next.field) return false;
  if ((existing.actorId ?? "") !== (next.actorId ?? "")) return false;
  return next.now - existing.at <= TASK_EVENT_COALESCE_MS;
}
