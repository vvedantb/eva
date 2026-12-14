/**
 * The bulk "Schedule Run": schedules each task at `scheduledAt`, or moves its
 * run there when it already has one, and counts the tasks that took it. A
 * task that is not To Do takes neither.
 */
export async function scheduleTaskRuns<TaskId>(
  ids: readonly TaskId[],
  schedule: (id: TaskId) => Promise<unknown>,
  reschedule: (id: TaskId) => Promise<unknown>,
): Promise<number> {
  const results = await Promise.all(
    ids.map((id) =>
      schedule(id).then(
        () => true,
        () =>
          reschedule(id).then(
            () => true,
            () => false,
          ),
      ),
    ),
  );
  return results.filter(Boolean).length;
}

/** The bulk schedule dialog's title and button: "Schedule 3 tasks". */
export function scheduleTasksLabel(count: number): string {
  return `Schedule ${count} task${count === 1 ? "" : "s"}`;
}

/** Why some selected tasks were not scheduled, or null when all were. */
export function scheduleTasksError(scheduled: number, count: number): string | null {
  if (scheduled === count) return null;
  if (scheduled === 0) return "Failed to schedule any selected tasks. Only todo tasks can be scheduled.";
  return `Scheduled ${scheduled} of ${count} tasks. ${count - scheduled} failed (may not be in todo status).`;
}
