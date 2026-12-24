"use node";

import { v } from "convex/values";
import { action } from "../_generated/server";
import { getInstallationOctokit } from "../githubAuth";
import { getActionRepoWithAccess } from "../functions";
import { rejectSandboxCaller } from "../_auth/sandboxIdentity";

const reviewSideValidator = v.union(v.literal("LEFT"), v.literal("RIGHT"));

const reviewCommentInputValidator = v.object({
  path: v.string(),
  body: v.string(),
  line: v.number(),
  side: reviewSideValidator,
  startLine: v.union(v.number(), v.null()),
  startSide: v.union(reviewSideValidator, v.null()),
});

/**
 * Posts a pull request review — an overall body plus inline comments — as the
 * eva GitHub App. GitHub validates the anchors and the event (it refuses to
 * approve a PR the app itself opened, for instance), so failures are thrown
 * with GitHub's own message rather than being second-guessed here.
 *
 * `headSha` is the commit the reviewer read. It pins the verdict and the line
 * anchors, so a push that lands meanwhile is not approved unseen.
 */
export const submitPrReview = action({
  args: {
    repoId: v.id("githubRepos"),
    prNumber: v.number(),
    headSha: v.string(),
    event: v.union(
      v.literal("COMMENT"),
      v.literal("APPROVE"),
      v.literal("REQUEST_CHANGES"),
    ),
    body: v.string(),
    comments: v.array(reviewCommentInputValidator),
  },
  returns: v.object({
    reviewId: v.number(),
    htmlUrl: v.string(),
    state: v.string(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ reviewId: number; htmlUrl: string; state: string }> => {
    await rejectSandboxCaller(ctx);
    const repo = await getActionRepoWithAccess(ctx, args.repoId);

    const body = args.body.trim();
    const octokit = await getInstallationOctokit(repo.installationId);
    const { data } = await octokit.rest.pulls.createReview({
      owner: repo.owner,
      repo: repo.name,
      pull_number: args.prNumber,
      commit_id: args.headSha,
      event: args.event,
      body: body.length > 0 ? body : undefined,
      comments:
        args.comments.length > 0
          ? args.comments.map((comment) => ({
              path: comment.path,
              body: comment.body,
              line: comment.line,
              side: comment.side,
              start_line: comment.startLine ?? undefined,
              start_side: comment.startSide ?? undefined,
            }))
          : undefined,
    });

    return {
      reviewId: data.id,
      htmlUrl: data.html_url,
      state: data.state,
    };
  },
});

/**
 * Posts a plain conversation comment, as the eva GitHub App. Pull request
 * comments are issue comments as far as the API is concerned, which is why this
 * does not go through the review endpoints: a comment is not a verdict, and
 * sending it as one would show up on GitHub as a review.
 */
export const addPrComment = action({
  args: {
    repoId: v.id("githubRepos"),
    prNumber: v.number(),
    body: v.string(),
  },
  returns: v.object({
    id: v.number(),
    htmlUrl: v.string(),
  }),
  handler: async (ctx, args): Promise<{ id: number; htmlUrl: string }> => {
    await rejectSandboxCaller(ctx);
    const repo = await getActionRepoWithAccess(ctx, args.repoId);

    const body = args.body.trim();
    if (body.length === 0) throw new Error("Comment cannot be empty");

    const octokit = await getInstallationOctokit(repo.installationId);
    const { data } = await octokit.rest.issues.createComment({
      owner: repo.owner,
      repo: repo.name,
      issue_number: args.prNumber,
      body,
    });

    return { id: data.id, htmlUrl: data.html_url };
  },
});
