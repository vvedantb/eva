import { entityPathSegment } from "@/lib/numId";

export function sessionRowHref(basePath: string, task: { numId?: number }): string {
  const segment = entityPathSegment(task);
  return segment === null
    ? `${basePath}/sessions`
    : `${basePath}/sessions/${segment}`;
}
