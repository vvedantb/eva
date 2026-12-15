/**
 * The session page an old `/quick-tasks/<numId>` link opens at
 * (`agentTasks.sessionPageByNumId`). `isSessionRecord` marks a developer
 * session's task record, which opens as that session.
 */
export interface QuickTaskSessionPage {
  sessionId: string;
  numId: number;
  isSessionRecord: boolean;
}

/** The `/sessions/N/<segment>` that shows a quick task's Task surface. */
export const QUICK_TASK_SESSION_DETAIL_SEGMENT = "task";

/**
 * A quick task's surface at its session's address: the Task surface at
 * `/sessions/N/task`, a sandbox tab at `/sessions/N/<tab>`, Review at its
 * unified diffs.
 */
export function quickTaskSessionHref(
  basePath: string,
  sessionNumId: number,
  sandboxTab: string | undefined,
): string {
  const session = `${basePath}/sessions/${sessionNumId}`;
  if (sandboxTab === undefined) {
    return `${session}/${QUICK_TASK_SESSION_DETAIL_SEGMENT}`;
  }
  return sandboxTab === "review"
    ? `${session}/review/diffs/unified`
    : `${session}/${sandboxTab}`;
}

/**
 * Whether a quick-task link leaves for its session. A session record always
 * does. A quick task does too, except where the caller keeps quick tasks in
 * place (`sessionRecordsOnly`: the web Quick Tasks list pane, the phone task
 * screen).
 */
export function quickTaskOpensSession(
  page: QuickTaskSessionPage | null,
  sessionRecordsOnly: boolean,
): page is QuickTaskSessionPage {
  if (page === null) return false;
  return page.isSessionRecord || !sessionRecordsOnly;
}

/**
 * Where an old `/quick-tasks/<numId>` link opens on the web, or null when it
 * stays (a draft, a project task, or a quick task in the list pane). A session
 * record opens its session page; a quick task opens its Task surface, or the
 * sandbox tab the old address named.
 */
export function quickTaskLinkHref(
  basePath: string,
  page: QuickTaskSessionPage | null,
  options: { sandboxTab: string | undefined; sessionRecordsOnly: boolean },
): string | null {
  if (!quickTaskOpensSession(page, options.sessionRecordsOnly)) return null;
  if (page.isSessionRecord) return `${basePath}/sessions/${page.numId}`;
  return quickTaskSessionHref(basePath, page.numId, options.sandboxTab);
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
