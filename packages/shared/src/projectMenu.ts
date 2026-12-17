import { archiveCopy } from "./archive";
import { DONE_LABELS } from "./sessionDone";

/**
 * The project row menu, as data, for both apps: the web project menu
 * (`ProjectCardMenuItems`, on the sidebar row, the board card and the project
 * header) and the phone long-press sheet (`useProjectActions`). `projectLead`
 * and `copy` open a submenu (a sheet page on the phone); `projectCopyActions`
 * lists the Copy items.
 */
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

/**
 * The actions in menu order and groups; a divider goes between two groups. A
 * live project: Rename, Regenerate title, Project Lead and Mark as Done (or
 * Reopen, once a person marked it Done), then Copy, then Delete. A deleted project is read-only: Copy only; the delete toast's Undo
 * is the way back. Web-only
 * items (Open in new tab, Edit details, the PR submenus) and the session items
 * that do not fit a project (Fork, Commit & push, Send for Review, Add to
 * project, Group into project) are not here.
 */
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

/** The toasts after Mark as Done or Reopen, on the web and the phone. */
export function projectCompletedCopy(completed: boolean): {
  success: string;
  failure: string;
} {
  return completed
    ? { success: "Project marked Done", failure: "Couldn't mark the project Done" }
    : { success: "Project reopened", failure: "Couldn't reopen the project" };
}

/** The Copy submenu: the link needs the project's address, the branch name a branch. */
export function projectCopyActions(project: { hasLink: boolean; branchName?: string }): ProjectCopyAction[] {
  const actions: ProjectCopyAction[] = ["copyTitle"];
  if (project.hasLink) actions.push("copyLink");
  if (project.branchName) actions.push("copyBranchName");
  return actions;
}
