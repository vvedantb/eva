import { ARCHIVE_LABEL, UNARCHIVE_LABEL } from "./archive";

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
  | "copy"
  | "unarchive"
  | "archive";

export type ProjectCopyAction = "copyTitle" | "copyLink" | "copyBranchName";

export const PROJECT_MENU_LABELS: Record<ProjectMenuAction | ProjectCopyAction, string> = {
  rename: "Rename",
  regenerateTitle: "Regenerate title",
  projectLead: "Project Lead",
  copy: "Copy",
  copyTitle: "Title",
  copyLink: "Link",
  copyBranchName: "Branch name",
  unarchive: UNARCHIVE_LABEL,
  archive: ARCHIVE_LABEL,
};

/**
 * The actions in menu order and groups; a divider goes between two groups. A
 * live project: Rename, Regenerate title and Project Lead, then Copy, then
 * Archive. An archived project is read-only: Copy, then Unarchive. Web-only
 * items (Open in new tab, Edit details, the PR submenus) and the session items
 * that do not fit a project (Fork, Commit & push, Send for Review, Add to
 * project, Group into project) are not here.
 */
export function projectMenuActions(project: { archived: boolean }): ProjectMenuAction[][] {
  if (project.archived) return [["copy"], ["unarchive"]];
  return [["rename", "regenerateTitle", "projectLead"], ["copy"], ["archive"]];
}

/** The Copy submenu: the link needs the project's address, the branch name a branch. */
export function projectCopyActions(project: { hasLink: boolean; branchName?: string }): ProjectCopyAction[] {
  const actions: ProjectCopyAction[] = ["copyTitle"];
  if (project.hasLink) actions.push("copyLink");
  if (project.branchName) actions.push("copyBranchName");
  return actions;
}
