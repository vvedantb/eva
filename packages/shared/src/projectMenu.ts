import { archiveCopy } from "./archive";
import { DONE_LABELS } from "./sessionDone";

export type ProjectMenuAction =
  | "rename"
  | "regenerateTitle"
  | "projectLead"
  | "markDone"
  | "reopen"
  | "copy"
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
  archive: archiveCopy("project").label,
};

export function projectMenuActions(project: {
  archived: boolean;
  completed: boolean;
}): ProjectMenuAction[][] {
  if (project.archived) return [["copy"]];
  return [
    ["rename", "regenerateTitle", "projectLead", project.completed ? "reopen" : "markDone"],
    ["copy"],
    ["archive"],
  ];
}

export function projectCompletedCopy(completed: boolean): {
  success: string;
  failure: string;
} {
  return completed
    ? { success: "Project marked Done", failure: "Couldn't mark the project Done" }
    : { success: "Project reopened", failure: "Couldn't reopen the project" };
}

export function projectCopyActions(project: { hasLink: boolean; branchName?: string }): ProjectCopyAction[] {
  const actions: ProjectCopyAction[] = ["copyTitle"];
  if (project.hasLink) actions.push("copyLink");
  if (project.branchName) actions.push("copyBranchName");
  return actions;
}
