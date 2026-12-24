import { archiveCopy } from "./archive";
import { PROJECT_BOARD_COPY, type SessionBoardAction } from "./sessionBoard";
import { DONE_LABELS } from "./sessionDone";

export type ProjectMenuAction =
  | "rename"
  | "regenerateTitle"
  | "projectLead"
  | "markDone"
  | "reopen"
  | "copy"
  | "addToBoard"
  | "removeFromBoard"
  | "archive";

export type ProjectCopyAction = "copyTitle" | "copyLink" | "copyBranchName";

export const PROJECT_MENU_LABELS: Record<ProjectMenuAction | ProjectCopyAction, string> = {
  rename: "Rename",
  regenerateTitle: "Regenerate title",
  projectLead: "Project Lead",
  markDone: DONE_LABELS.markDone,
  reopen: DONE_LABELS.reopen,
  copy: "Copy",
  copyTitle: "Title",
  copyLink: "Link",
  copyBranchName: "Branch name",
  addToBoard: PROJECT_BOARD_COPY.add.label,
  removeFromBoard: PROJECT_BOARD_COPY.remove.label,
  archive: archiveCopy("project").label,
};

export function projectMenuActions(project: {
  archived: boolean;
  completed: boolean;
  boardAction: SessionBoardAction | null;
}): ProjectMenuAction[][] {
  if (project.archived) return [["copy"]];
  const last: ProjectMenuAction[] = ["archive"];
  if (project.boardAction !== null) {
    last.unshift(project.boardAction === "add" ? "addToBoard" : "removeFromBoard");
  }
  return [
    ["rename", "regenerateTitle", "projectLead", project.completed ? "reopen" : "markDone"],
    ["copy"],
    last,
  ];
}

export function projectCompletedFailure(completed: boolean): string {
  return completed ? "Couldn't mark the project Done" : "Couldn't reopen the project";
}

export function projectCopyActions(project: { hasLink: boolean; branchName?: string }): ProjectCopyAction[] {
  const actions: ProjectCopyAction[] = ["copyTitle"];
  if (project.hasLink) actions.push("copyLink");
  if (project.branchName) actions.push("copyBranchName");
  return actions;
}
