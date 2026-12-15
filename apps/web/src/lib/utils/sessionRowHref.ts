import { entityPathSegment } from "@/lib/numId";

/**
 * Where a task row opens: its session. A row with no session number yet
 * opens the old `/quick-tasks/<task numId>` address, which finds the
 * session (or the project of a project task).
 */
export function sessionRowHref(
  basePath: string,
  task: { numId?: number; sessionNumId?: number },
): string {
  if (task.sessionNumId !== undefined) {
    return `${basePath}/sessions/${task.sessionNumId}`;
  }
  const segment = entityPathSegment(task);
  return segment === null
    ? `${basePath}/sessions`
    : `${basePath}/quick-tasks/${segment}`;
}
