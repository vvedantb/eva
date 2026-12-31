"use node";

import { v } from "convex/values";
import { RequestError } from "octokit";
import { action } from "../_generated/server";
import { fallbackUnlessLimited, getInstallationOctokit } from "../githubAuth";
import { getActionRepoWithAccess } from "../functions";
import { invalidatePrOverviewCache } from "./prOverview";

const MAX_CANDIDATES = 100;

const candidateValidator = v.object({
  login: v.string(),
  avatarUrl: v.union(v.string(), v.null()),
});

const repoLabelValidator = v.object({
  name: v.string(),
  color: v.string(),
  description: v.union(v.string(), v.null()),
});

/**
 * Who may be asked to review or be assigned. GitHub's assignee list is the
 * narrower of the two (it excludes users who can only read), and a reviewer who
 * cannot be assigned is a rarer problem than a list that omits half the team, so
 * collaborators are the source and GitHub rejects the impossible cases.
 */
export const listPullRequestCandidates = action({
  args: { repoId: v.id("githubRepos") },
  returns: v.object({
    users: v.array(candidateValidator),
    labels: v.array(repoLabelValidator),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    users: { login: string; avatarUrl: string | null }[];
    labels: { name: string; color: string; description: string | null }[];
  }> => {
    const repo = await getActionRepoWithAccess(ctx, args.repoId);

    const octokit = await getInstallationOctokit(repo.installationId);
    const [collaborators, labels] = await Promise.all([
      octokit.rest.repos
        .listCollaborators({
          owner: repo.owner,
          repo: repo.name,
          per_page: MAX_CANDIDATES,
        })
        .catch(fallbackUnlessLimited({ data: [] })),
      octokit.rest.issues
        .listLabelsForRepo({
          owner: repo.owner,
          repo: repo.name,
          per_page: MAX_CANDIDATES,
        })
        .catch(fallbackUnlessLimited({ data: [] })),
    ]);

    return {
      users: collaborators.data.map((user) => ({
        login: user.login,
        avatarUrl: user.avatar_url ?? null,
      })),
      labels: labels.data.map((label) => ({
        name: label.name,
        color: label.color ?? "cccccc",
        description: label.description ?? null,
      })),
    };
  },
});

/**
 * Adds or removes one reviewer, assignee or label. One value per call: a call
 * that replaced the whole list would drop what someone else just picked.
 */
export const setPullRequestMeta = action({
  args: {
    repoId: v.id("githubRepos"),
    prNumber: v.number(),
    field: v.union(
      v.literal("reviewers"),
      v.literal("assignees"),
      v.literal("labels"),
    ),
    value: v.string(),
    selected: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const repo = await getActionRepoWithAccess(ctx, args.repoId);
    const { rest } = await getInstallationOctokit(repo.installationId);
    const { value, selected } = args;
    const target = { owner: repo.owner, repo: repo.name };
    const pull = { ...target, pull_number: args.prNumber };
    const issue = { ...target, issue_number: args.prNumber };

    if (args.field === "reviewers") {
      await (selected
        ? rest.pulls.requestReviewers({ ...pull, reviewers: [value] })
        : rest.pulls.removeRequestedReviewers({ ...pull, reviewers: [value] }));
    } else if (args.field === "assignees") {
      await (selected
        ? rest.issues.addAssignees({ ...issue, assignees: [value] })
        : rest.issues.removeAssignees({ ...issue, assignees: [value] }));
    } else {
      await (selected
        ? rest.issues.addLabels({ ...issue, labels: [value] })
        : rest.issues.removeLabel({ ...issue, name: value }).catch((error) => {
            if (!(error instanceof RequestError && error.status === 404)) {
              throw error;
            }
          }));
    }

    await invalidatePrOverviewCache(ctx, {
      repoId: args.repoId,
      prNumber: args.prNumber,
    });
    return null;
  },
});
