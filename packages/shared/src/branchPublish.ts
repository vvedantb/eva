/**
 * Every branch Eva creates and publishes is namespaced under this prefix, and
 * independent gates key off it: Vercel skips git deployments for `eva/**`
 * (root and `apps/web/vercel.json`), the turn-end push and checkpoint act only
 * on an eva-owned branch, and `isEvaOwnedBranch` allows force-push recovery
 * only on one. A builder that escapes the prefix loses all of them silently.
 */
export const EVA_BRANCH_PREFIX = "eva/";

/**
 * Eva only ever rewrites history on GitHub for branches it created. The same
 * rule guards the user-confirmed session force-push (`_sessions/sandbox.ts`).
 */
export function isEvaOwnedBranch(branchName: string): boolean {
  return branchName.startsWith(EVA_BRANCH_PREFIX);
}

/**
 * A chat's side branch is `<chat branch>-<slug>`: the agent pushes it and opens
 * its own PR, which Eva links to the chat.
 */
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

/**
 * Which branch a sandbox may publish, as one explicit state machine. Both
 * publishers run it: the callback's turn-end push (`turnPersist.ts`) and the
 * workflow's publish step (`pushBranchToOrigin`). Before, each had its own
 * rules and they disagreed: the turn-end push sent any `eva/` branch, the
 * workflow refused everything but the chat branch and its side branches, and
 * a detached HEAD failed every later turn (carepulse-ts project 12, Dec 2026).
 *
 * States, from `facts.currentBranch` ("" or "HEAD" when detached):
 *   chat      the chat branch                     → publish it
 *   side      `<chat branch>-<slug>`              → publish it, unless `pinned`
 *                                                   (`manualSideBranchPublish`)
 *   detached  no branch                           → switch to the chat branch,
 *                                                   unless `strayCommits` (on no
 *                                                   branch or origin ref) > 0
 *   other     any other branch                    → create the chat branch at
 *                                                   HEAD if missing, else refuse
 * A switch or create is followed by a second plan, which then says publish.
 */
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
