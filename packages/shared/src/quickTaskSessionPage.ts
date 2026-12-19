export interface QuickTaskSessionPage {
  sessionId: string;
  numId: number;
}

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
  page: QuickTaskSessionPage,
  sandboxTab: string | undefined,
): string {
  return sandboxTab === undefined
    ? `${basePath}/sessions/${page.numId}`
    : sessionSurfaceHref(basePath, page.numId, sandboxTab);
}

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

export type SessionOwnerShape<TaskId> =
  | { kind: "standalone"; taskId: TaskId }
  | { kind: "task"; taskId: TaskId }
  | { kind: "project" }
  | { kind: "projectPreview" }
  | { kind: "ave" };

export function sessionTaskId<TaskId>(
  owner: SessionOwnerShape<TaskId>,
): TaskId | undefined {
  return owner.kind === "standalone" ? owner.taskId : undefined;
}

export function sessionOpensOnTask(status: string | undefined): boolean {
  return status === "draft" || status === "todo";
}
