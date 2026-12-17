"use node";

import { v } from "convex/values";
import { RequestError } from "octokit";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import { getInstallationOctokit } from "../githubAuth";

const MAX_ATTEMPTS = 3;
const RETRY_MS = 30_000;

/**
 * Creates the project branch on GitHub from the project base, once. An
 * existing branch is left as it is. A failed attempt retries twice, then
 * throws, so the error shows in the logs.
 */
export const ensureProjectBranch = internalAction({
  args: {
    installationId: v.number(),
    owner: v.string(),
    name: v.string(),
    branch: v.string(),
    baseBranch: v.string(),
    attempt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      await createBranchIfMissing(args);
    } catch (error) {
      if (args.attempt >= MAX_ATTEMPTS) throw error;
      await ctx.scheduler.runAfter(
        RETRY_MS,
        internal._projects.projectBranchActions.ensureProjectBranch,
        { ...args, attempt: args.attempt + 1 },
      );
    }
    return null;
  },
});

async function createBranchIfMissing(args: {
  installationId: number;
  owner: string;
  name: string;
  branch: string;
  baseBranch: string;
}): Promise<void> {
  const octokit = await getInstallationOctokit(args.installationId);
  const repo = { owner: args.owner, repo: args.name };
  try {
    await octokit.rest.git.getRef({ ...repo, ref: `heads/${args.branch}` });
    return;
  } catch (error) {
    if (!(error instanceof RequestError && error.status === 404)) throw error;
  }
  const { data: base } = await octokit.rest.git.getRef({
    ...repo,
    ref: `heads/${args.baseBranch}`,
  });
  try {
    await octokit.rest.git.createRef({
      ...repo,
      ref: `refs/heads/${args.branch}`,
      sha: base.object.sha,
    });
  } catch (error) {
    const createdByParallelRun =
      error instanceof RequestError && error.status === 422;
    if (!createdByParallelRun) throw error;
  }
}
