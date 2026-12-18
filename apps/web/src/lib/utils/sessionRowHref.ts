import { entityPathSegment } from "@/lib/numId";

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
