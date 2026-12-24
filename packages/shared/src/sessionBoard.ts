/** The `sessions` row fields that decide who may move it on or off the Board. */
export interface SessionBoardShape {
  personal?: true | "removed";
  workStatus?: string;
  projectId?: string;
  userId: string;
  createdBy?: string;
}

export type SessionBoardAction = "add" | "remove";

/**
 * How the viewer may change a session's place on the team's Board: only the
 * person who started it, and only once it runs. A To Do session or a Draft
 * lives on the Board alone, and a project session belongs to its project.
 */
export function sessionBoardAction(
  session: SessionBoardShape,
  viewerId: string | undefined,
): SessionBoardAction | null {
  if ((session.createdBy ?? session.userId) !== viewerId) return null;
  if (session.projectId !== undefined) return null;
  if (session.workStatus !== "in_progress" && session.workStatus !== "done") return null;
  return session.personal === undefined ? "remove" : "add";
}

export const SESSION_BOARD_COPY: Record<
  SessionBoardAction,
  { label: string; success: string; failure: string }
> = {
  add: {
    label: "Add to Board",
    success: "Added to the Board",
    failure: "Couldn't add the session to the Board",
  },
  remove: {
    label: "Remove from Board",
    success: "Removed from the Board",
    failure: "Couldn't remove the session from the Board",
  },
};
