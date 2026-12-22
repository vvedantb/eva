"use node";

import { ActionCache } from "@convex-dev/action-cache";
import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { api, components, internal } from "../_generated/api";
import { getInstallationOctokit, getRepoOctokit } from "../githubAuth";
import { getActionRepoWithAccess } from "../functions";

const MAX_LIST_PAGES = 3;
const REST_NEXT = "rest:2";

function reviewSummary(text: string, head: string, base: string) {
  const prefix = text.slice(0, 1200).replace(/[\uD800-\uDBFF]$/, "");
  return { head, base, body: prefix, truncated: prefix.length < text.length };
}

const PR_HEADER_CACHE_TTL_MS = 60_000;

const pullRequestListItemValidator = v.object({
  number: v.number(),
  title: v.string(),
  state: v.union(v.literal("open"), v.literal("closed")),
  draft: v.boolean(),
  authorLogin: v.union(v.string(), v.null()),
  updatedAt: v.string(),
  createdAt: v.string(),
  htmlUrl: v.string(),
  summary: v.optional(v.object({
    head: v.string(),
    base: v.string(),
    body: v.string(),
    truncated: v.boolean(),
  })),
});

type PullRequestListItem = {
  number: number;
  title: string;
  state: "open" | "closed";
  draft: boolean;
  authorLogin: string | null;
  updatedAt: string;
  createdAt: string;
  htmlUrl: string;
  summary?: { head: string; base: string; body: string; truncated: boolean };
};

const pullRequestHeaderValidator = v.object({
  number: v.number(),
  title: v.string(),
  status: v.union(v.literal("open"), v.literal("closed"), v.literal("merged")),
  draft: v.boolean(),
  authorLogin: v.union(v.string(), v.null()),
  authorAvatarUrl: v.union(v.string(), v.null()),
  htmlUrl: v.string(),
  updatedAt: v.string(),
  additions: v.number(),
  deletions: v.number(),
  changedFiles: v.number(),
});

type PullRequestHeader = {
  number: number;
  title: string;
  status: "open" | "closed" | "merged";
  draft: boolean;
  authorLogin: string | null;
  authorAvatarUrl: string | null;
  htmlUrl: string;
  updatedAt: string;
  additions: number;
  deletions: number;
  changedFiles: number;
};

type ReviewPage = {
  repository: {
    pullRequests: {
      nodes: Array<{
        number: number;
        title: string;
        state: "OPEN" | "CLOSED" | "MERGED";
        isDraft: boolean;
        body?: string;
        headRefName?: string;
        baseRefName?: string;
        author: { login: string; __typename: string } | null;
        updatedAt: string;
        createdAt: string;
        url: string;
      }>;
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  } | null;
};

const reviewListQuery = `
  query ReviewList($owner: String!, $name: String!, $states: [PullRequestState!], $after: String, $summary: Boolean!) {
    repository(owner: $owner, name: $name) {
      pullRequests(first: 100, after: $after, states: $states, orderBy: {field: UPDATED_AT, direction: DESC}) {
        nodes {
          number title state isDraft author { __typename login } updatedAt createdAt url
          body @include(if: $summary)
          headRefName @include(if: $summary)
          baseRefName @include(if: $summary)
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

type ReviewBatch = { rows: PullRequestListItem[]; next: string | null };
type ReviewWindow = { kind: "all" } | { kind: "first" } | { kind: "remaining"; after: string };

async function reviewList(
  octokit: Awaited<ReturnType<typeof getInstallationOctokit>>,
  repo: { owner: string; name: string },
  state: "open" | "closed" | "all",
  window: ReviewWindow,
): Promise<ReviewBatch> {
  const states = state === "open" ? ["OPEN"] : state === "closed" ? ["CLOSED", "MERGED"] : ["OPEN", "CLOSED", "MERGED"];
  const rows: PullRequestListItem[] = [];
  let after = window.kind === "remaining" ? window.after : null;
  for (let page = window.kind === "remaining" ? 1 : 0; page < MAX_LIST_PAGES; page++) {
    const result: ReviewPage = await octokit.graphql<ReviewPage>(reviewListQuery, {
      owner: repo.owner, name: repo.name, states, after, summary: window.kind !== "all",
    });
    const pulls = result.repository?.pullRequests;
    if (!pulls) throw new Error("Missing GitHub pull request list");
    for (const pr of pulls.nodes) {
      rows.push({
        number: pr.number,
        title: pr.title,
        state: pr.state === "OPEN" ? "open" : "closed",
        draft: pr.isDraft,
        authorLogin: pr.author?.__typename === "Bot" ? pr.author.login + "[bot]" : pr.author?.login ?? null,
        updatedAt: pr.updatedAt,
        createdAt: pr.createdAt,
        htmlUrl: pr.url,
        ...(pr.body !== undefined && pr.headRefName && pr.baseRefName
          ? { summary: reviewSummary(pr.body, pr.headRefName, pr.baseRefName) }
          : {}),
      });
    }
    if (!pulls.pageInfo.hasNextPage) break;
    after = pulls.pageInfo.endCursor;
    if (!after) throw new Error("Missing GitHub pull request cursor");
    if (window.kind === "first") return { rows, next: after };
  }
  return { rows, next: null };
}

const listArgs = {
  repoId: v.id("githubRepos"),
  state: v.union(v.literal("open"), v.literal("closed"), v.literal("all")),
};

async function loadReviews(
  ctx: ActionCtx,
  args: { repoId: Id<"githubRepos">; state: "open" | "closed" | "all" },
  window: ReviewWindow,
): Promise<ReviewBatch> {
  const repo = await getActionRepoWithAccess(ctx, args.repoId);
  const octokit = await getInstallationOctokit(repo.installationId);
  if (window.kind !== "remaining" || window.after !== REST_NEXT) {
    const projected = await reviewList(octokit, repo, args.state, window).catch(() => null);
    if (projected !== null) return projected;
  }
  const pulls: PullRequestListItem[] = [];
  for (let page = window.kind === "remaining" ? 2 : 1; page <= MAX_LIST_PAGES; page++) {
    const { data } = await octokit.rest.pulls.list({
      owner: repo.owner,
      repo: repo.name,
      state: args.state,
      sort: "updated",
      direction: "desc",
      per_page: 100,
      page,
    });
    for (const pr of data) {
      pulls.push({
        number: pr.number,
        title: pr.title,
        state: pr.state === "open" ? "open" : "closed",
        draft: pr.draft === true,
        authorLogin: pr.user?.login ?? null,
        updatedAt: pr.updated_at,
        createdAt: pr.created_at,
        htmlUrl: pr.html_url,
        ...(window.kind !== "all" && pr.head && pr.base
          ? { summary: reviewSummary(pr.body ?? "", pr.head.ref, pr.base.ref) }
          : {}),
      });
    }
    if (data.length < 100) break;
    if (window.kind === "first") return { rows: pulls, next: REST_NEXT };
  }

  return { rows: pulls, next: null };
}

export const listPullRequests = action({
  args: listArgs,
  returns: v.array(pullRequestListItemValidator),
  handler: async (ctx, args): Promise<PullRequestListItem[]> =>
    (await loadReviews(ctx, args, { kind: "all" })).rows,
});

export const listReviewBatch = action({
  args: { ...listArgs, after: v.optional(v.string()), full: v.optional(v.boolean()) },
  returns: v.object({ rows: v.array(pullRequestListItemValidator), next: v.union(v.string(), v.null()) }),
  handler: (ctx, args): Promise<ReviewBatch> =>
    loadReviews(ctx, args, args.after !== undefined
      ? { kind: "remaining", after: args.after }
      : { kind: args.full ? "all" : "first" }),
});

export const fetchPullRequestHeader = internalAction({
  args: {
    repoId: v.id("githubRepos"),
    prNumber: v.number(),
  },
  returns: pullRequestHeaderValidator,
  handler: async (ctx, args): Promise<PullRequestHeader> => {
    const { repo, octokit } = await getRepoOctokit(ctx, args.repoId);
    const { data: pr } = await octokit.rest.pulls.get({
      owner: repo.owner,
      repo: repo.name,
      pull_number: args.prNumber,
    });

    return {
      number: pr.number,
      title: pr.title,
      status: pr.merged ? "merged" : pr.state === "open" ? "open" : "closed",
      draft: pr.draft === true,
      authorLogin: pr.user?.login ?? null,
      authorAvatarUrl: pr.user?.avatar_url ?? null,
      htmlUrl: pr.html_url,
      updatedAt: pr.updated_at,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changed_files,
    };
  },
});

const prHeaderCache = new ActionCache(components.actionCache, {
  action: internal._github.pullRequests.fetchPullRequestHeader,
  name: "prHeaderV2",
  ttl: PR_HEADER_CACHE_TTL_MS,
});

export const getPullRequestHeader = action({
  args: {
    repoId: v.id("githubRepos"),
    prNumber: v.number(),
    force: v.optional(v.boolean()),
  },
  returns: pullRequestHeaderValidator,
  handler: async (ctx, args): Promise<PullRequestHeader> => {
    await getActionRepoWithAccess(ctx, args.repoId);

    return await prHeaderCache.fetch(
      ctx,
      { repoId: args.repoId, prNumber: args.prNumber },
      { force: args.force === true },
    );
  },
});

/**
 * The header of a PR addressed the way a link names it (owner/name#number), for
 * the hover card on GitHub PR links in chat. Null when no repo the caller can
 * read matches, so a link to someone else's repo shows no card rather than an
 * error. Shares the header cache with the Reviews page.
 */
export const getPullRequestCard = action({
  args: { owner: v.string(), name: v.string(), prNumber: v.number() },
  returns: v.union(pullRequestHeaderValidator, v.null()),
  handler: async (ctx, args): Promise<PullRequestHeader | null> => {
    const repoId = await ctx.runQuery(
      api.githubRepos.findAccessibleIdByOwnerAndName,
      { owner: args.owner, name: args.name },
    );
    if (repoId === null) return null;
    return await prHeaderCache.fetch(ctx, {
      repoId,
      prNumber: args.prNumber,
    });
  },
});

export async function invalidatePrHeaderCache(
  ctx: ActionCtx,
  args: { repoId: Id<"githubRepos">; prNumber: number },
): Promise<void> {
  await prHeaderCache.remove(ctx, args);
}
