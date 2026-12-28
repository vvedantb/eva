import type { PrState } from "./prState";
import type { BoardAction } from "./boardAction";

export type SessionMenuAction =
  | "rename"
  | "regenerateTitle"
  | "fork"
  | "copyTitle"
  | "copyLink"
  | "copyBranchName"
  | "commitPush"
  | "openPr"
  | "sendForReview"
  | "addToProject"
  | "groupIntoProject"
  | "addToBoard"
  | "removeFromBoard"
  | "reopen"
  | "markDone"
  | "delete";

export function sessionMenuActions(session: {
  archived: boolean;
  branchName?: string;
  prUrl?: string;
  hideGit: boolean;
  prState?: PrState;
  hasUnpushedWork?: boolean;
  boardAction?: BoardAction | null;
  workStatus?: string;
  computerId?: string;
  controlsComputer?: boolean;
}): SessionMenuAction[][] {
  const showGit = !session.hideGit && session.controlsComputer !== true;
  const main: SessionMenuAction[] = [
    "rename",
    "regenerateTitle",
    ...(session.controlsComputer ? [] : (["fork"] as const)),
    "copyTitle",
    "copyLink",
  ];
  if (showGit && session.branchName) main.push("copyBranchName");
  const pr: SessionMenuAction[] = [];
  if (session.hasUnpushedWork) pr.push("commitPush");
  if (showGit && session.prUrl) pr.push("openPr");
  if (showGit && canSendSessionForReview(session)) pr.push("sendForReview");
  const last: SessionMenuAction[] = [session.archived ? "reopen" : "markDone"];
  if (session.workStatus === "todo") last.push("delete");
  const move: SessionMenuAction[] = canJoinProject(session) ? ["addToProject", "groupIntoProject"] : [];
  if (session.boardAction === "add") move.push("addToBoard");
  if (session.boardAction === "remove") move.push("removeFromBoard");
  const groups: SessionMenuAction[][] = [main, pr, move, last];
  return groups.filter((group) => group.length > 0);
}

/** A chat on a computer is private to its person, so it stays out of projects. */
export function canJoinProject(session: { archived: boolean; computerId?: string }): boolean {
  return !session.archived && session.computerId === undefined;
}

export function canSendSessionForReview(session: {
  branchName?: string;
  prState?: PrState;
  controlsComputer?: boolean;
}): boolean {
  if (!session.branchName || session.controlsComputer === true) return false;
  return session.prState === undefined || session.prState === "draft";
}

export function sessionForkBlockedReason(session: { sandboxId?: string; isExecuting?: boolean }): string | null {
  if (session.sandboxId === undefined) return "No sandbox";
  if (session.isExecuting === true) return "Agent working";
  return null;
}
