import {
  isDetachedHead,
  isEvaOwnedBranch,
  planBranchPublish,
} from "@eva/shared/branchPublish";
import {
  AUTO_PUBLISH_BRANCH_GIT_CONFIG,
  CHAT_BRANCH_GIT_CONFIG,
  COMMIT_EXCLUDE_PATHSPECS,
} from "@eva/shared/gitDefaults";
import { REQUIRE_TASK_COMMIT, RUN_ID } from "../config.js";
import { log } from "../utils.js";
import { requestGitStateCheck } from "./branchWatcher.js";
import {
  git,
  isReadOnlyCheckout,
  readCurrentBranch,
  readGitConfig,
} from "./gitExec.js";

const PUSH_TIMEOUT_MS = 60_000;

const COMMIT_ADD_ARGS = ["add", "-A", "--", ...COMMIT_EXCLUDE_PATHSPECS];

type BranchSyncResult =
  | { status: "ready"; remoteExists: boolean }
  | { status: "failed" };

function localBranchRewroteOwnHistory(branch: string, remoteRef: string): boolean {
  const remoteTip = git(["rev-parse", "--verify", remoteRef]);
  const reflog = git(["reflog", "show", "--format=%H", `refs/heads/${branch}`]);
  if (!remoteTip.ok || !reflog.ok || remoteTip.stdout.length === 0) {
    return false;
  }
  return reflog.stdout
    .split("\n")
    .map((line) => line.trim())
    .includes(remoteTip.stdout);
}

function isMissingRemoteRef(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("couldn't find remote ref") ||
    lower.includes("could not find remote ref")
  );
}

function isNonFastForwardPush(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("non-fast-forward") ||
    lower.includes("fetch first") ||
    (lower.includes("[rejected]") && lower.includes("failed to push"))
  );
}

function synchronizeForPush(branch: string): BranchSyncResult {
  const remoteRef = `refs/remotes/origin/${branch}`;
  const fetch = git(
    [
      "fetch",
      "--no-tags",
      "origin",
      `+refs/heads/${branch}:${remoteRef}`,
    ],
    { timeoutMs: PUSH_TIMEOUT_MS },
  );
  if (!fetch.ok) {
    if (isMissingRemoteRef(fetch.out)) {
      git(["update-ref", "-d", remoteRef]);
      return { status: "ready", remoteExists: false };
    }
    log(`persistTurnWork: fetch failed: ${fetch.out.slice(0, 200)}`);
    return { status: "failed" };
  }

  const divergence = git([
    "rev-list",
    "--left-right",
    "--count",
    `${remoteRef}...refs/heads/${branch}`,
  ]);
  if (!divergence.ok) {
    log(
      `persistTurnWork: divergence check failed: ${divergence.out.slice(0, 200)}`,
    );
    return { status: "failed" };
  }
  if (/^0\s+\d+$/.test(divergence.stdout)) {
    return { status: "ready", remoteExists: true };
  }
  if (/^[1-9]\d*\s+0$/.test(divergence.stdout)) {
    const fastForward = git(["merge", "--ff-only", remoteRef]);
    if (fastForward.ok) {
      return { status: "ready", remoteExists: true };
    }
    log(
      `persistTurnWork: fast-forward failed: ${fastForward.out.slice(0, 200)}`,
    );
    return { status: "failed" };
  }
  if (/^[1-9]\d*\s+[1-9]\d*$/.test(divergence.stdout)) {
    if (localBranchRewroteOwnHistory(branch, remoteRef)) {
      log(
        `persistTurnWork: skipped merge — local branch rewrote its own history vs origin/${branch}; left to the workflow publish`,
      );
      return { status: "failed" };
    }
    const merge = git(["merge", "--no-edit", remoteRef], {
      timeoutMs: PUSH_TIMEOUT_MS,
    });
    if (merge.ok) {
      return { status: "ready", remoteExists: true };
    }
    git(["merge", "--abort"]);
    log(`persistTurnWork: merge failed: ${merge.out.slice(0, 200)}`);
    return { status: "failed" };
  }
  log(`persistTurnWork: unexpected divergence: ${divergence.out}`);
  return { status: "failed" };
}

function tipAlreadyPublished(exclusion: readonly string[]): boolean {
  const unpushed = git(["rev-list", "--count", "HEAD", "--not", ...exclusion]);
  return unpushed.ok && unpushed.stdout === "0";
}

/**
 * Makes the turn's work durable BEFORE the completion mutation is posted:
 * commits any uncommitted changes (safety net for agents that skipped the
 * prompt's commit convention) and pushes unpushed commits to origin.
 *
 * Why here and not the workflow's post-completion push step: the sandbox VM
 * can die at any moment (provider runtime cap, OOM, platform stop) and a hard
 * death takes no snapshot — the next resume rolls the filesystem back to the
 * pre-turn snapshot. Anything not on origin at that moment is erased. Session
 * 53 and task 213 (6 Aug 2026) both lost completed turns to exactly that
 * window. Once this has run, "turn completed" implies "work is on origin".
 *
 * Deliberately skipped for automation runs (RUN_ID / REQUIRE_TASK_COMMIT): the
 * automation workflow owns commit semantics there — the commit gate must keep
 * failing agents that did not commit, and the run's own push/PR steps follow.
 * A task run is a chat turn now, so it persists like any other.
 * Pushes only the chat branch or its side branches (`planBranchPublish`, the
 * rule the workflow's publish step also runs), never another chat's branch,
 * main or a base branch. A detached HEAD switches back to the chat branch,
 * carrying uncommitted work when git allows, so that work is saved too.
 * Creating a missing chat branch is left to the workflow. With the sender's
 * `manualSideBranchPublish` flag on, side branches are left alone too; the
 * UI's "Commit & push" covers them.
 * A read-only sandbox (`READ_ONLY_CHECKOUT_GIT_CONFIG`, a project
 * coordinator's) never commits or pushes: its token cannot push, so a commit
 * there could only strand. Its checkout resets to origin's chat branch
 * instead, so a child-task branch the agent checked out, or a stray commit,
 * never leaks into the next turn (project 8, Dec 2026).
 * Best-effort throughout: failure must never fail the turn.
 */
export function persistTurnWork(): void {
  if (REQUIRE_TASK_COMMIT || RUN_ID) return;
  try {
    if (isReadOnlyCheckout()) {
      restoreReadOnlyCheckout();
    } else {
      commitAndPushTurnWork();
    }
  } finally {
    requestGitStateCheck();
  }
}

function restoreReadOnlyCheckout(): void {
  const branch = readGitConfig(CHAT_BRANCH_GIT_CONFIG);
  if (!isEvaOwnedBranch(branch)) return;
  const remoteRef = `refs/remotes/origin/${branch}`;
  const fetch = git(
    ["fetch", "--no-tags", "origin", `+refs/heads/${branch}:${remoteRef}`],
    { timeoutMs: PUSH_TIMEOUT_MS },
  );
  if (!fetch.ok) {
    log(`persistTurnWork: read-only fetch failed: ${fetch.out.slice(0, 200)}`);
  }
  const from = readCurrentBranch();
  const reset = git(["switch", "--discard-changes", "-C", branch, remoteRef]);
  log(
    `persistTurnWork: read-only checkout ${from} -> origin/${branch} ${reset.ok ? "ok" : "failed: " + reset.out.slice(0, 200)}`,
  );
}

function settleTurnCheckout(): string | null {
  const pinnedBranch = readGitConfig(AUTO_PUBLISH_BRANCH_GIT_CONFIG);
  const currentAtStart = readCurrentBranch();
  const chatBranch =
    readGitConfig(CHAT_BRANCH_GIT_CONFIG) ||
    pinnedBranch ||
    (isEvaOwnedBranch(currentAtStart) ? currentAtStart : "");
  if (!isEvaOwnedBranch(chatBranch)) return null;

  for (let step = 0; step < 2; step += 1) {
    const currentBranch = step === 0 ? currentAtStart : readCurrentBranch();
    const plan = planBranchPublish({
      currentBranch,
      chatBranch,
      chatBranchExists: git([
        "show-ref",
        "--verify",
        "--quiet",
        `refs/heads/${chatBranch}`,
      ]).ok,
      pinned: pinnedBranch === chatBranch,
      strayCommits: isDetachedHead(currentBranch)
        ? Number(
            git(["rev-list", "--count", "HEAD", "--not", "--branches", "--remotes"])
              .stdout,
          ) || 0
        : 0,
    });
    switch (plan.action) {
      case "publish":
        return plan.branch;
      case "switch-to-chat": {
        const sw = git(["switch", chatBranch]);
        log(
          `persistTurnWork: detached HEAD; switch to ${chatBranch} ${sw.ok ? "ok" : "failed: " + sw.out.slice(0, 200)}`,
        );
        if (!sw.ok) return null;
        break;
      }
      case "create-chat":
        log(`persistTurnWork: skipped — no local ${chatBranch}; left to the workflow publish`);
        return null;
      case "skip":
      case "refuse":
        log(`persistTurnWork: skipped — ${plan.reason}`);
        return null;
    }
  }
  return null;
}

function commitAndPushTurnWork(): void {
  const startedAt = Date.now();

  const branch = settleTurnCheckout();
  if (branch === null) return;

  const dirty = git(["status", "--porcelain"]);
  if (dirty.ok && dirty.out.length > 0) {
    git(COMMIT_ADD_ARGS);
    const staged = git(["diff", "--cached", "--quiet"]);
    if (!staged.ok) {
      const commit = git([
        "commit",
        "-m",
        "task: checkpoint uncommitted work at turn end",
      ]);
      log(
        `persistTurnWork: auto-commit ${commit.ok ? "created" : "failed: " + commit.out.slice(0, 200)}`,
      );
    }
  }

  if (tipAlreadyPublished([`refs/remotes/origin/${branch}`])) return;

  const refspec = `refs/heads/${branch}:refs/heads/${branch}`;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const sync = synchronizeForPush(branch);
    if (sync.status === "failed") return;

    const exclusion = sync.remoteExists
      ? [`refs/remotes/origin/${branch}`]
      : ["--remotes=origin"];
    if (tipAlreadyPublished(exclusion)) return;

    const push = git(["push", "origin", refspec], {
      timeoutMs: PUSH_TIMEOUT_MS,
    });
    if (push.ok) {
      log(
        `persistTurnWork: push ok branch=${branch} in ${Date.now() - startedAt}ms`,
      );
      return;
    }
    if (attempt < 2 && isNonFastForwardPush(push.out)) {
      log(
        `persistTurnWork: remote moved during push; refetching branch=${branch}`,
      );
      continue;
    }
    log(
      `persistTurnWork: push failed: ${push.out.slice(0, 200)} branch=${branch} in ${Date.now() - startedAt}ms`,
    );
    return;
  }
}
