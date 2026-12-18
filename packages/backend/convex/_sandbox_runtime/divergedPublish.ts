
export function parseGitNameOnlyList(output: string): string[] {
  const names: string[] = [];
  for (const line of output.split("\n")) {
    const name = line.trim();
    if (name.length > 0) names.push(name);
  }
  return names;
}

export function rewrittenBranchIsOwnHistory(
  remoteTipSha: string,
  localBranchReflogShas: readonly string[],
): boolean {
  const tip = remoteTipSha.trim();
  return tip.length > 0 && localBranchReflogShas.includes(tip);
}

const REWRITTEN_BRANCH_MARKER = "into a rewritten local branch";

export function rewrittenBranchPublishError(branchName: string): string {
  return `Refusing to merge origin/${branchName} ${REWRITTEN_BRANCH_MARKER}: origin/${branchName} points at a commit this sandbox's branch used to hold, so the local branch rebased, reset or amended past it. Local work is intact and GitHub still has the old history. Eva only force-pushes eva/ branches automatically, and ${branchName} is not one. Updating the PR needs a force-push, and a base-branch retarget if you rebased onto a new base: check origin/${branchName} for work to keep, then run \`git push --force-with-lease origin ${branchName}\` in the sandbox.`;
}

export function publishErrorNeedsForcePush(errorDetail: string): boolean {
  return errorDetail.includes(REWRITTEN_BRANCH_MARKER);
}
