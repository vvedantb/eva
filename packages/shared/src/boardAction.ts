/** The `sessions` or `projects` row fields that decide its place on the Board. */
export interface BoardWork {
  personal?: true;
  repoId: string;
  userId: string;
  createdBy?: string;
  projectLead?: string;
  projectId?: string;
  workStatus?: string;
  archivedAt?: number;
}

export type BoardAction = "add" | "remove";

function ownsWork(work: BoardWork, viewerId: string | undefined): boolean {
  if (viewerId === undefined) return false;
  return (work.createdBy ?? work.userId) === viewerId || work.projectLead === viewerId;
}

/**
 * How the viewer may change where a session or project shows: the person who
 * started it, a project's lead, or whoever manages its app's Board (a team
 * owner or an Eva admin). A To Do session or a Draft lives on the Board alone,
 * a Done session always shows there,
 * a project's session follows its project, and an archived project stays as
 * it is.
 */
export function boardAction(
  work: BoardWork,
  viewer: { id: string | undefined; managesBoard: boolean },
): BoardAction | null {
  if (!viewer.managesBoard && !ownsWork(work, viewer.id)) return null;
  if (work.projectId !== undefined || work.archivedAt !== undefined) return null;
  if (work.workStatus !== undefined && work.workStatus !== "in_progress") return null;
  return work.personal ? "add" : "remove";
}

/**
 * True for personal work that is not the viewer's. The Board shows no personal
 * work at all; lists and search leave out only this. It is no access rule: the
 * link opens for everyone with repo access.
 */
export function isSomeoneElsesPersonal(work: BoardWork, viewerId: string | undefined): boolean {
  return work.personal === true && !ownsWork(work, viewerId);
}

export const BOARD_COPY: Record<BoardAction, { label: string; success: string; failure: string }> = {
  add: {
    label: "Add to Board",
    success: "Added to the Board",
    failure: "Couldn't add it to the Board",
  },
  remove: {
    label: "Remove from Board",
    success: "Removed from the Board",
    failure: "Couldn't remove it from the Board",
  },
};
