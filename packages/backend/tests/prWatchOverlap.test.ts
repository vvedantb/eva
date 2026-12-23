import { convexTest } from "convex-test";
import { v } from "convex/values";
import { afterEach, beforeEach, expect, mock, setSystemTime, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import { internalAction } from "../convex/_generated/server";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { newPrWatch, PR_WATCH_DEBOUNCE_MS } from "../convex/_pullRequests/watchEvaluate";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const PR_URL = "https://github.com/vvedantb/eva/pull/1";
const TIMEOUT_MS = 30_000;

const failingPr = {
  repository: {
    pullRequest: {
      state: "OPEN",
      headRefOid: "sha1",
      mergeable: "MERGEABLE",
      commits: {
        nodes: [
          {
            commit: {
              statusCheckRollup: {
                contexts: {
                  nodes: [
                    {
                      __typename: "CheckRun",
                      name: "lint",
                      status: "COMPLETED",
                      conclusion: "FAILURE",
                      detailsUrl: null,
                      isRequired: true,
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  },
};

const github = { duringRead: async () => {} };
const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => ({
    graphql: async () => {
      const { duringRead } = github;
      github.duringRead = async () => {};
      await duringRead();
      return failingPr;
    },
    paginate: async () => [],
    rest: { pulls: {}, issues: {} },
  }),
}));

const slug = process.env.GITHUB_APP_SLUG;
beforeEach(() => {
  vi.useFakeTimers();
  process.env.GITHUB_APP_SLUG = "eva";
});
afterEach(() => {
  setSystemTime();
  vi.useRealTimers();
  if (slug === undefined) delete process.env.GITHUB_APP_SLUG;
  else process.env.GITHUB_APP_SLUG = slug;
});

async function watchedPr() {
  const wakes: string[] = [];
  const t = convexTest(schema, {
    ...modules,
    "../convex/mcp/nodeActions.ts": async () => ({
      orchestratorSendMessage: internalAction({
        args: v.any(),
        handler: async (_ctx, args) => {
          wakes.push(args.message);
        },
      }),
    }),
  });
  const pullRequestId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix the login bug",
      status: "closed",
    });
    return await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 1,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      watch: { ...newPrWatch(Date.now()), headSha: "sha1" },
      createdAt: 0,
      updatedAt: 0,
    });
  });
  const watch = () =>
    t.run(async (ctx) => (await ctx.db.get(pullRequestId))?.watch);
  const runDueCheck = async () => {
    const checkAt = (await watch())?.checkAt;
    if (checkAt === undefined) throw new Error("No check is due");
    setSystemTime(checkAt);
    await t.action(internal._pullRequests.watchCheck.check, {
      pullRequestId,
      checkAt,
    });
  };
  const webhook = () =>
    t.mutation(internal._pullRequests.watch.noteActivity, { prUrls: [PR_URL] });
  return { t, wakes, pullRequestId, watch, runDueCheck, webhook };
}

test(
  "a slow PR check and the next one wake the agent once for one failure",
  async () => {
    const { wakes, watch, runDueCheck, webhook } = await watchedPr();

    await webhook();
    github.duringRead = async () => {
      setSystemTime(Date.now() + PR_WATCH_DEBOUNCE_MS);
      await webhook();
      await runDueCheck();
    };
    await runDueCheck();
    expect(wakes).toHaveLength(1);

    await runDueCheck();
    expect(wakes).toHaveLength(1);
    expect((await watch())?.failedChecks).toEqual(["lint"]);
    expect((await watch())?.checkAt).toBeUndefined();
  },
  TIMEOUT_MS,
);

test(
  "asking to watch a PR again during a check still resets its comment budget",
  async () => {
    const { t, pullRequestId, watch, runDueCheck, webhook } = await watchedPr();
    const sessionId = await t.run(async (ctx) => {
      const row = await ctx.db.get(pullRequestId);
      if (row?.watch === undefined || row.owner.kind !== "session") {
        throw new Error("watched session PR missing");
      }
      await ctx.db.patch(pullRequestId, {
        watch: { ...row.watch, failedChecks: ["lint"], commentWakes: 9, botWakes: 4 },
      });
      return row.owner.sessionId;
    });
    await webhook();
    github.duringRead = async () => {
      await t.mutation(internal._pullRequests.watch.startWatch, {
        kind: "session",
        id: sessionId,
      });
    };
    await runDueCheck();
    expect(await watch()).toMatchObject({ commentWakes: 0, botWakes: 0 });
  },
  TIMEOUT_MS,
);
