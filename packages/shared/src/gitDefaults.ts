export const FALLBACK_GIT_BASE_BRANCH = "staging";

/**
 * Sandbox repo git config key naming the one branch Eva may auto-commit and
 * auto-push at turn end. Written per turn by `applyBranchPublishPolicy` when
 * the sender has the `manualSideBranchPublish` flag on, unset otherwise.
 * Unset means side branches of the chat branch are published too.
 */
export const AUTO_PUBLISH_BRANCH_GIT_CONFIG = "eva.autoPublishBranch";

/**
 * Sandbox repo git config key naming the chat's branch, written every turn by
 * `applyBranchPublishPolicy`, so the callback's turn-end push can run
 * `planBranchPublish` (`@eva/shared/branchPublish`) like the workflow does.
 */
export const CHAT_BRANCH_GIT_CONFIG = "eva.chatBranch";

/**
 * Sandbox repo git config key, "true" in a read-only sandbox (a project
 * coordinator's, `isReadOnlySandboxOwner`). Written every turn by
 * `applyBranchPublishPolicy`. The turn-end step then never commits or pushes:
 * it resets the checkout to origin's chat branch, so the next turn starts there.
 */
export const READ_ONLY_CHECKOUT_GIT_CONFIG = "eva.readOnlyCheckout";

/**
 * Pathspecs every Eva-made commit excludes. Captures are chat deliverables and
 * `plan.md` is scratch, never commits. Mirrors the agent-facing convention in
 * convex/_sessions/prompts.ts.
 */
export const COMMIT_EXCLUDE_PATHSPECS = [
  ":!*.png",
  ":!*.jpg",
  ":!*.jpeg",
  ":!*.gif",
  ":!*.webp",
  ":!*.webm",
  ":!*.mp4",
  ":!*.mov",
  ":!screenshots/",
  ":!recordings/",
  ":!plan.md",
];
