"use node";

import { v } from "convex/values";
import { errorMessage } from "@vvedantb/server";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { getInstallationOctokit } from "../githubAuth";
import type { PrLifecycleTransition } from "./prLifecycleActions";
import {
  convertPullRequestToDraft,
  markPullRequestReadyForReview,
  removeLegacyDraftLabel,
  syncPullRequestDraftState,
  type PullRequestTarget,
} from "./pullRequestDraftState";
import { getPullRequest, patchPullRequest } from "./pullRequestWrite";

/** Moves one PR on GitHub, unless it is there already. A merged PR stays as it is. */
export async function applyPrTransition(
  installationId: number,
  target: PullRequestTarget,
  transition: PrLifecycleTransition,
): Promise<void> {
  const label = `${transition.kind} PR #${target.pull_number} (${target.owner}/${target.repo})`;
  try {
    const octokit = await getInstallationOctokit(installationId);
    const pr = await getPullRequest(octokit, target);
    if (pr.merged) return;
    switch (transition.kind) {
      case "close":
        if (pr.state !== "closed") {
          await patchPullRequest(octokit, target, { state: "closed" });
        }
        break;
      case "reopen": {
        const open =
          pr.state === "closed"
            ? await patchPullRequest(octokit, target, { state: "open" })
            : pr;
        await syncPullRequestDraftState(octokit, open, transition.asReady);
        if (transition.asReady) await removeLegacyDraftLabel(octokit, target, open);
        break;
      }
      case "ready":
        await removeLegacyDraftLabel(octokit, target, pr);
        if (pr.draft) await markPullRequestReadyForReview(octokit, pr.node_id);
        break;
      case "draft":
        if (!pr.draft) await convertPullRequestToDraft(octokit, pr.node_id);
        break;
    }
    console.log(`[github] Applied ${label}`);
  } catch (error) {
    console.error(`[github] Failed to ${label}: ${errorMessage(error)}`);
  }
}

/** Applies a PR's wanted change, and any asked for meanwhile, one at a time. */
export const run = internalAction({
  args: { pullRequestId: v.id("pullRequests") },
  returns: v.null(),
  handler: async (ctx, { pullRequestId }): Promise<null> => {
    const next = (applied?: PrLifecycleTransition) =>
      ctx.runMutation(internal._github.prLifecycleActions.next, {
        pullRequestId,
        applied,
      });
    for (let job = await next(); job !== null; job = await next(job.transition)) {
      await applyPrTransition(
        job.installationId,
        { owner: job.owner, repo: job.repo, pull_number: job.prNumber },
        job.transition,
      );
    }
    return null;
  },
});
