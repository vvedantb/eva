/**
 * The session an old `/quick-tasks/<numId>` link opens
 * (`agentTasks.sessionPageByNumId`): a quick task is a session now.
 */
export interface QuickTaskSessionPage {
  sessionId: string;
  numId: number;
}

/** The `/sessions/N/<segment>` that shows a session's Task surface. */
export const SESSION_TASK_SEGMENT = "task";

/**
 * A session's surface at its address: the Task surface at `/sessions/N/task`
 * (`sandboxTab` undefined), a sandbox tab at `/sessions/N/<tab>`, Review at
 * its unified diffs.
 */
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

/**
 * Where an old `/quick-tasks/<numId>` link opens on the web: its session, at
 * the sandbox tab the old address named, else at the session's own default.
 */
export function quickTaskLinkHref(
  basePath: string,
  page: QuickTaskSessionPage,
  sandboxTab: string | undefined,
): string {
  return sandboxTab === undefined
    ? `${basePath}/sessions/${page.numId}`
    : sessionSurfaceHref(basePath, page.numId, sandboxTab);
}

/**
 * `agentTasks.sessionPageByNumId` args for a loaded repo row: its path, with
 * a monorepo app named by its folder, as `findRepoByPath` reads it.
 */
export function quickTaskSessionPageArgs(
  repo: { owner: string; name: string; rootDirectory?: string },
  numId: number,
): { owner: string; name: string; appName?: string; numId: number } {
  const appName = repo.rootDirectory?.split("/").pop();
  return {
    owner: repo.owner,
    name: repo.name,
    ...(appName ? { appName } : {}),
    numId,
  };
}

/** A session owner as clients read it (`sessions.owner`). */
export type SessionOwnerShape<TaskId> =
  | { kind: "standalone"; taskId: TaskId }
  | { kind: "task"; taskId: TaskId }
  | { kind: "project" };

/**
 * The task record behind a session's Task tab: a standalone session's own,
 * or the task that owns it. Old shape until `quickTasksToSessions` runs: a
 * quick task's session is still owned by its task (`kind: "task"`); the
 * caller sends one whose task has a project to the project instead.
 */
export function sessionTaskId<TaskId>(
  owner: SessionOwnerShape<TaskId>,
): TaskId | undefined {
  return owner.kind === "project" ? undefined : owner.taskId;
}

/**
 * Which side of the Task | Sandbox switch a session opens on when its
 * address names neither: Task while it is saved for later (Draft, To do),
 * Sandbox once its work has started.
 */
export function sessionOpensOnTask(status: string | undefined): boolean {
  return status === "draft" || status === "todo";
}
