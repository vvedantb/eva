import { expect, mock, test } from "bun:test";
import type { FunctionArgs } from "convex/server";
import { convexTest } from "convex-test";
import actionCache from "@convex-dev/action-cache/test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { modules } from "../tests/_helpers/convexModules";
import * as githubAuth from "../convex/githubAuth";
import { queryClient } from "../../../apps/web/src/lib/queryClient";
import { prefetchPrReview, prListQuery, prOverviewQuery } from "../../../apps/web/src/lib/prReviewQueries";

const timestamp = "2026-12-18T00:00:00Z";
const repo = { owner: "bench", name: "reviews" };
const empty = async () => ({ data: [] });
let pages = 0;
let details = 0;

const octokit = {
  graphql: async (query: string, args: { after?: string }) => {
    if (!query.includes("query ReviewList")) return null;
    pages++;
    const page = Number(args.after ?? 0);
    return { repository: { pullRequests: {
      nodes: Array.from({ length: 100 }, (_, i) => {
        const number = 300 - page * 100 - i;
        return {
          number, title: "Benchmark pull request " + number, state: "OPEN", isDraft: false,
          author: { login: "octocat", __typename: "User" }, updatedAt: timestamp,
          createdAt: timestamp, url: "https://github.com/bench/reviews/pull/" + number,
        };
      }),
      pageInfo: { hasNextPage: true, endCursor: String(page + 1) },
    } } };
  },
  rest: {
    pulls: {
      get: async () => {
        details++;
        return { data: {
          number: 300, title: "Benchmark pull request 300", state: "open", draft: false, labels: [],
          head: { ref: "branch", sha: "abc" }, base: { ref: "main" },
          additions: 10, deletions: 2, changed_files: 1, commits: 0,
          html_url: "https://github.com/bench/reviews/pull/300", created_at: timestamp, updated_at: timestamp,
        } };
      },
      listReviewComments: empty, listReviews: empty, listCommits: empty,
    },
    issues: { listComments: empty },
    repos: { listDeployments: empty, getCombinedStatusForRef: async () => ({ data: { statuses: [] } }) },
    checks: { listForRef: async () => ({ data: { check_runs: [], total_count: 0 } }) },
  },
};

const auth = { ...githubAuth };
mock.module("../convex/githubAuth", () => ({
  ...auth,
  getInstallationOctokit: async () => octokit,
  getRepoOctokit: async () => ({ repo, octokit }),
}));

test("Reviews streams the first page, shares the hover and reuses warm data", async () => {
  const t = convexTest(schema, modules);
  actionCache.register(t);
  const subject = "reviews-bench";
  const user = t.withIdentity({ subject });
  const repoId = await t.run(async ({ db }) => {
    const connectedBy = await db.insert("users", { clerkId: subject });
    return db.insert("githubRepos", { ...repo, connectedBy, installationId: 1 });
  });
  const data: Record<string, number[]> = {};
  for (let i = 0; i <= 20; i++) {
    queryClient.clear();
    pages = 0;
    details = 0;
    let first = 0;
    let listCalls = 0;
    let overviewCalls = 0;
    const list = prListQuery(async args => {
      listCalls++;
      if (args.after) {
        expect(first).toBeGreaterThan(0);
        expect(pages).toBe(1);
        expect(queryClient.getQueryData(["pr", "list", repoId, "open"])).toHaveLength(100);
      }
      return user.action(api.github.listReviewBatch, args);
    }, repoId, "open");
    const start = performance.now();
    const unsubscribe = queryClient.getQueryCache().subscribe(event => {
      if (event.type === "updated" && event.action.type === "success" && !first) {
        first = performance.now() - start;
      }
    });
    void queryClient.prefetchQuery(list);
    const rows = await queryClient.fetchQuery(list);
    unsubscribe();
    const full = performance.now() - start;
    expect(first).toBeGreaterThan(0);
    expect(rows).toHaveLength(300);
    expect(rows[299]?.number).toBe(1);
    const getOverview = (args: FunctionArgs<typeof api.github.getPullRequestOverview>) => {
      overviewCalls++;
      return user.action(api.github.getPullRequestOverview, { ...args, force: true });
    };
    const overview = prOverviewQuery(getOverview, repoId, 300);
    const opened = performance.now();
    prefetchPrReview(queryClient, getOverview, repoId, 300);
    const detail = await queryClient.fetchQuery(overview);
    const cold = performance.now() - opened;
    expect(detail.number).toBe(300);
    const revisit = performance.now();
    await Promise.all([queryClient.fetchQuery(list), queryClient.fetchQuery(overview)]);
    const warm = performance.now() - revisit;
    expect([listCalls, pages, overviewCalls, details]).toEqual([2, 3, 1, 1]);
    if (i) {
      for (const [name, value] of Object.entries({ firstPage: first, fullList: full, overview: cold, revisit: warm })) {
        (data["reviews." + name] ??= []).push(value);
      }
    }
  }
  queryClient.clear();
  if (process.env.EVA_REVIEW_SAMPLES) await Bun.write(process.env.EVA_REVIEW_SAMPLES, JSON.stringify(data));
}, 30000);
