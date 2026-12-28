import { archiveCopy } from "./archive";
import { BOARD_COPY, type BoardAction } from "./boardAction";
import { DONE_LABELS } from "./sessionDone";

export type ProjectMenuAction =
  | "rename"
  | "regenerateTitle"
  | "projectLead"
  | "markDone"
  | "reopen"
  | "copyLink"
  | "addToBoard"
  | "removeFromBoard"
  | "archive";

export const PROJECT_MENU_LABELS: Record<ProjectMenuAction, string> = {
  rename: "Rename",
  regenerateTitle: "Regenerate title",
  projectLead: "Project Lead",
  markDone: DONE_LABELS.markDone,
  reopen: DONE_LABELS.reopen,
  copyLink: "Copy link",
  addToBoard: BOARD_COPY.add.label,
  removeFromBoard: BOARD_COPY.remove.label,
  archive: archiveCopy("project").label,
};

export function projectMenuActions(project: {
  archived: boolean;
  completed: boolean;
  boardAction: BoardAction | null;
}): ProjectMenuAction[][] {
  if (project.archived) return [["copyLink"]];
  const last: ProjectMenuAction[] = ["archive"];
  if (project.boardAction !== null) {
    last.unshift(project.boardAction === "add" ? "addToBoard" : "removeFromBoard");
  }
  return [
    ["rename", "regenerateTitle", "projectLead", project.completed ? "reopen" : "markDone"],
    ["copyLink"],
    last,
  ];
}

export function projectCompletedFailure(completed: boolean): string {
  return completed ? "Couldn't mark the project Done" : "Couldn't reopen the project";
}
