"use node";

import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { getInstallationOctokit } from "../githubAuth";
import { listPullRequestFiles, summarizePullRequestDiff } from "../_github/prRecapService";
import { isReviewedFile } from "./prompt";

export const readDiff = internalAction({
  args: {
    installationId: v.number(),
    owner: v.string(),
    repo: v.string(),
    prNumber: v.number(),
  },
  returns: v.object({
    diffText: v.string(),
    changedLines: v.number(),
    truncated: v.boolean(),
  }),
  handler: async (_ctx, args) => {
    const octokit = await getInstallationOctokit(args.installationId);
    const files = await listPullRequestFiles(octokit, args);
    const diff = summarizePullRequestDiff(
      files.filter((file) => isReviewedFile(file.filename)),
    );
    return {
      diffText: diff.diffText,
      changedLines: diff.additions + diff.deletions,
      truncated: diff.truncated,
    };
  },
});
