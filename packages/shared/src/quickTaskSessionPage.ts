import {
  projectTaskPromptAction,
  type ProjectTaskRow,
} from "./projectView";

export const SESSION_PROPERTIES_TAB = "properties";

export const PENDING_COMPOSER_PLACEHOLDER = "Add to the message...";

export function quickTaskLinkHref(
  basePath: string,
  sessionNumId: number,
  sandboxTab: string | undefined,
): string {
  const session = `${basePath}/sessions/${sessionNumId}`;
  if (sandboxTab === undefined) return session;
  return sandboxTab === "review"
    ? `${session}/review/diffs/unified`
    : `${session}/${sandboxTab}`;
}

/** A `sessions` row's role fields, as `sessions.get` returns them. */
export interface SessionRoleShape {
  workStatus?: string;
  projectId?: string;
}

/** True for standalone work: a session outside any project with a work record. */
export function isStandaloneWorkSession(session: SessionRoleShape): boolean {
  return session.projectId === undefined && session.workStatus !== undefined;
}

/** True while a standalone session is in To Do or a draft, whether or not it ran before. */
export function sessionAwaitsStart(session: SessionRoleShape): boolean {
  return (
    isStandaloneWorkSession(session) &&
    (session.workStatus === "draft" || session.workStatus === "todo")
  );
}

/**
 * True for a standalone session that has never run: its chat shows the saved
 * prompt as a pending card, and the first message sent starts it. A chat that works on
 * a computer itself starts with its first message, so it never waits.
 */
export function isPendingSession(
  session: SessionRoleShape & { controlsComputer?: boolean },
  hasRuns: boolean | undefined,
): boolean {
  return hasRuns === false && session.controlsComputer !== true && sessionAwaitsStart(session);
}

/** What the pending prompt card offers: start it, or wait for the project's Eva. */
export function promptCardAction(
  row: ProjectTaskRow & { projectId?: string },
  state: { hasActiveRun: boolean; readOnly: boolean },
): "start" | "with_eva" | undefined {
  if (row.projectId !== undefined) return projectTaskPromptAction(row, state);
  return row.workStatus === "todo" && !state.hasActiveRun && !state.readOnly
    ? "start"
    : undefined;
}
