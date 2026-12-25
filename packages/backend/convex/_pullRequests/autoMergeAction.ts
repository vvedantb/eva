"use node";

import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { getInstallationOctokit, GitHubLimitError } from "../githubAuth";
import { markPrReady } from "../_github/pullRequestDraftState";
import type { RepoRef } from "../_automationEvents/flush";
import { autoMergeBlocker } from "./autoMergeSafety";
import { readPullRequest } from "./watchCheck";
import { prCiState } from "./watchEvaluate";

type Outcome =
  | { kind: "merged" }
  | { kind: "retry" }
  | { kind: "held"; reason: string };

async function mergeIfSafe(
  ref: RepoRef,
  installationId: number,
  prNumber: number,
  headSha: string,
): Promise<Outcome> {
  const { octokit, owner, repo } = ref;
  const target = { owner, repo, pull_number: prNumber };
  const [live, { data: pr }, files] = await Promise.all([
    readPullRequest(ref, prNumber),
    octokit.rest.pulls.get(target),
    octokit.paginate(octokit.rest.pulls.listFiles, { ...target, per_page: 100 }),
  ]);
  if (
    !live.open ||
    live.headSha !== headSha ||
    pr.head.sha !== headSha ||
    prCiState(live.checks) !== "green" ||
    live.mergeability !== "mergeable"
  ) {
    return { kind: "retry" };
  }
  const base = pr.base.repo;
  if (pr.base.ref !== base.default_branch) {
    return { kind: "held", reason: `It does not merge into ${base.default_branch}` };
  }
  if (files.length !== pr.changed_files) {
    return { kind: "held", reason: "It changes too many files to check" };
  }
  const blocker = autoMergeBlocker(files);
  if (blocker !== null) return { kind: "held", reason: blocker };

  if (pr.draft) await markPrReady(installationId, target);
  try {
    await octokit.rest.pulls.merge({
      ...target,
      sha: headSha,
      merge_method:
        base.allow_squash_merge !== false
          ? "squash"
          : base.allow_merge_commit !== false
            ? "merge"
            : "rebase",
    });
    return { kind: "merged" };
  } catch (error) {
    if (pr.draft || error instanceof GitHubLimitError) return { kind: "retry" };
    return { kind: "held", reason: `GitHub refused the merge: ${errorMessage(error)}` };
  }
}

export const merge = internalAction({
  args: {
    pullRequestId: v.id("pullRequests"),
    headSha: v.string(),
    owner: v.string(),
    name: v.string(),
    installationId: v.number(),
    prNumber: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { pullRequestId, headSha, installationId, prNumber } = args;
    let outcome: Outcome;
    try {
      outcome = await mergeIfSafe(
        {
          octokit: await getInstallationOctokit(installationId),
          owner: args.owner,
          repo: args.name,
        },
        installationId,
        prNumber,
        headSha,
      );
    } catch (error) {
      console.error(
        `[autoMerge] ${args.owner}/${args.name}#${prNumber}: ${errorMessage(error)}`,
      );
      outcome = { kind: "retry" };
    }
    console.log(
      `[autoMerge] ${args.owner}/${args.name}#${prNumber} at ${headSha}: ${outcome.kind}`,
    );
    if (outcome.kind === "held") {
      await ctx.runMutation(internal._pullRequests.autoMerge.hold, {
        pullRequestId,
        headSha,
        reason: outcome.reason,
      });
    } else if (outcome.kind === "retry") {
      await ctx.runMutation(internal._pullRequests.autoMerge.release, {
        pullRequestId,
        headSha,
      });
    }
    return null;
  },
});
