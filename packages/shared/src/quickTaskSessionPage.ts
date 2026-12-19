export const SESSION_TASK_SEGMENT = "task";

export function sessionSurfaceHref(
  basePath: string,
  sessionNumId: number,
  sandboxTab: string | undefined,
): string {
  const session = `${basePath}/sessions/${sessionNumId}`;
  if (sandboxTab === undefined) return `${session}/${SESSION_TASK_SEGMENT}`;
  return sandboxTab === "review"
    ? `${session}/review/diffs/unified`
    : `${session}/${sandboxTab}`;
}

export function quickTaskLinkHref(
  basePath: string,
  sessionNumId: number,
  sandboxTab: string | undefined,
): string {
  return sandboxTab === undefined
    ? `${basePath}/sessions/${sessionNumId}`
    : sessionSurfaceHref(basePath, sessionNumId, sandboxTab);
}

/** A `sessions` row's role fields, as `sessions.get` returns them. */
export interface SessionRoleShape {
  workStatus?: string;
  projectId?: string;
  owner?: { kind: string };
}

/**
 * True for standalone work: a session outside any project with a work
 * record. Its page opens on the Task tab. Old shape until tasksIntoSessions
 * runs: `owner.kind === "standalone"`.
 */
export function isStandaloneWorkSession(session: SessionRoleShape): boolean {
  if (session.projectId !== undefined) return false;
  return session.workStatus !== undefined || session.owner?.kind === "standalone";
}

export function sessionOpensOnTask(status: string | undefined): boolean {
  return status === "draft" || status === "todo";
}
