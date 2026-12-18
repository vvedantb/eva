export const EVA_BRANCH_PREFIX = "eva/";

export function isEvaOwnedBranch(branchName: string): boolean {
  return branchName.startsWith(EVA_BRANCH_PREFIX);
}

export function isChatSideBranch(
  currentBranch: string,
  chatBranch: string,
): boolean {
  return (
    isEvaOwnedBranch(chatBranch) &&
    currentBranch.length > chatBranch.length + 1 &&
    currentBranch.startsWith(`${chatBranch}-`)
  );
}

export type CheckoutFacts = {
  currentBranch: string;
  chatBranch: string;
  chatBranchExists: boolean;
  pinned: boolean;
  strayCommits: number;
};

export type PublishPlan =
  | { action: "publish"; branch: string }
  | { action: "switch-to-chat" }
  | { action: "create-chat" }
  | { action: "skip"; reason: string }
  | { action: "refuse"; reason: string };

export function isDetachedHead(currentBranch: string): boolean {
  return currentBranch === "" || currentBranch === "HEAD";
}

export function planBranchPublish(facts: CheckoutFacts): PublishPlan {
  const { currentBranch, chatBranch } = facts;
  if (currentBranch === chatBranch) {
    return { action: "publish", branch: chatBranch };
  }
  if (isChatSideBranch(currentBranch, chatBranch)) {
    return facts.pinned
      ? {
          action: "skip",
          reason: `side branch ${currentBranch} is left unpublished by the branch policy`,
        }
      : { action: "publish", branch: currentBranch };
  }
  if (isDetachedHead(currentBranch)) {
    if (!facts.chatBranchExists) {
      return {
        action: "refuse",
        reason: `sandbox is on a detached HEAD and ${chatBranch} does not exist`,
      };
    }
    if (facts.strayCommits > 0) {
      return {
        action: "refuse",
        reason: `sandbox is on a detached HEAD with ${facts.strayCommits} commit(s) on no branch. Run \`git switch -c <name>\` to keep them, then \`git switch ${chatBranch}\``,
      };
    }
    return { action: "switch-to-chat" };
  }
  if (!facts.chatBranchExists) return { action: "create-chat" };
  return {
    action: "refuse",
    reason: `sandbox is on ${currentBranch}, not ${chatBranch}. Run \`git switch ${chatBranch}\``,
  };
}
