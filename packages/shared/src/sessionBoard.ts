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

/** The `projects` row fields that decide who may move it on or off the Board. */
export interface ProjectBoardShape {
  offBoard?: true;
  userId: string;
  projectLead?: string;
}

function ownsProject(project: ProjectBoardShape, viewerId: string | undefined): boolean {
  return viewerId !== undefined && (project.userId === viewerId || project.projectLead === viewerId);
}

/** How the viewer may change a project's place on the Board: only its creator or its lead. */
export function projectBoardAction(
  project: ProjectBoardShape,
  viewerId: string | undefined,
): SessionBoardAction | null {
  if (!ownsProject(project, viewerId)) return null;
  return project.offBoard ? "add" : "remove";
}

/**
 * True for a project its creator or lead took off the Board, seen by anyone
 * else: lists and search leave it out. It is no access rule: the project's
 * link opens for everyone with repo access.
 */
export function isSomeoneElsesOffBoard(
  project: ProjectBoardShape,
  viewerId: string | undefined,
): boolean {
  return project.offBoard === true && !ownsProject(project, viewerId);
}

export type BoardCopy = Record<
  SessionBoardAction,
  { label: string; success: string; failure: string }
>;

export const SESSION_BOARD_COPY: BoardCopy = {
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

export const PROJECT_BOARD_COPY: BoardCopy = {
  add: { ...SESSION_BOARD_COPY.add, failure: "Couldn't add the project to the Board" },
  remove: { ...SESSION_BOARD_COPY.remove, failure: "Couldn't remove the project from the Board" },
};
