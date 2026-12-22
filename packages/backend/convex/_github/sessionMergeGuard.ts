"use node";

import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { getInstallationOctokit } from "../githubAuth";
import { errorMessage } from "@vvedantb/server";

export const verifySessionPrMerged = internalAction({
  args: {
    prUrl: v.string(),
    mergeCommitSha: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const pr = await ctx.runQuery(internal.pullRequests.getByUrlInternal, {
      prUrl: args.prUrl,
    });
    if (!pr || pr.state !== "merged" || pr.owner.kind !== "session") {
      return null;
    }
    const sessionId = pr.owner.sessionId;

    const repo = await ctx.runQuery(internal.githubRepos.getInternal, {
      id: pr.repoId,
    });
    if (!repo) return null;

    let associatedPrNumbers: number[];
    try {
      const octokit = await getInstallationOctokit(repo.installationId);
      const { data } =
        await octokit.rest.repos.listPullRequestsAssociatedWithCommit({
          owner: repo.owner,
          repo: repo.name,
          commit_sha: args.mergeCommitSha,
        });
      associatedPrNumbers = data.map((candidate) => candidate.number);
    } catch (error) {
      console.error(
        `[verifySessionPrMerged] failed to check association for sessionId=${sessionId} sha=${args.mergeCommitSha}: ${errorMessage(error)}`,
      );
      return null;
    }

    if (associatedPrNumbers.length === 0) return null;

    const isForeign = !associatedPrNumbers.includes(pr.prNumber);
    if (!isForeign) return null;

    await ctx.runMutation(internal.sessions.detachForeignMergedPr, {
      pullRequestId: pr._id,
    });

    await ctx.runMutation(internal.sessionWorkflow.postSystemAlert, {
      sessionId,
      content:
        "GitHub auto-marked this session's PR as merged because identical commits landed via another PR. The session stays open — Eva has detached the old PR, and a new PR will be created on your next push. Tip: to ship work separately without this, ask the agent for a duplicate PR (it squashes onto a fresh branch with new commit SHAs).",
    });

    return null;
  },
});
