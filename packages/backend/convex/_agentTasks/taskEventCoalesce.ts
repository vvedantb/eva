export const TASK_EVENT_COALESCE_MS = 5 * 60 * 1000;

export type TaskEventCoalesceCandidate = {
  field: string;
  actorId: string | undefined;
  at: number;
};

export function shouldCoalesceTaskEvent(
  existing: TaskEventCoalesceCandidate,
  next: { field: string; actorId: string | undefined; now: number },
): boolean {
  if (existing.field !== next.field) return false;
  if ((existing.actorId ?? "") !== (next.actorId ?? "")) return false;
  return next.now - existing.at <= TASK_EVENT_COALESCE_MS;
}
