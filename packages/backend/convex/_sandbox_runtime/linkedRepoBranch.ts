import { quote } from "shell-quote";

export function freshCloneCheckoutCommand(
  path: string,
  branchName: string,
  baseBranch: string,
  branchExistsRemotely: boolean,
): string {
  const startPoint = branchExistsRemotely
    ? `origin/${branchName}`
    : `origin/${baseBranch}`;
  return `cd ${quote([path])} && git checkout -B ${quote([branchName])} ${quote([startPoint])}`;
}

export function resumeCheckoutCommand(
  path: string,
  branchName: string,
  baseBranch: string,
  branchExistsLocally: boolean,
): string {
  return branchExistsLocally
    ? `cd ${quote([path])} && git checkout ${quote([branchName])}`
    : `cd ${quote([path])} && git checkout -B ${quote([branchName])} ${quote([`origin/${baseBranch}`])}`;
}

export function branchExistsRemoteCommand(
  path: string,
  branchName: string,
): string {
  return `cd ${quote([path])} && git ls-remote --heads origin ${quote([branchName])}`;
}
