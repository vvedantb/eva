import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, mock, setSystemTime, test, vi } from "bun:test";
import { readableServerError } from "@eva/shared";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { newPrWatch, PR_WATCH_UNREADABLE_MS } from "../convex/_pullRequests/watchEvaluate";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const HOUR_S = 3600;
const realGithubAuth = { ...GithubAuth };
const { createOctokit, GitHubLimitError } = realGithubAuth;
const octokit = () => createOctokit({ auth: "token" });
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => octokit(),
  getRepoOctokit: async () => ({
    repo: { owner: "acme", name: "app", installationId: 1 },
    octokit: octokit(),
  }),
}));

type Reply = (path: string, method: string) => Response;
const realFetch = globalThis.fetch;
let calls: string[] = [];
let reply: Reply = () => Response.json({});
beforeEach(() => {
  calls = [];
  const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${pathname}`);
    return reply(pathname, method);
  };
  globalThis.fetch = Object.assign(fake, { preconnect: realFetch.preconnect });
});
afterEach(() => {
  setSystemTime();
  vi.restoreAllMocks();
  globalThis.fetch = realFetch;
});

function recordRetryDelays() {
  const delays: number[] = [];
  const clock = new Proxy(globalThis.setTimeout, {
    apply(schedule, receiver, args) {
      const ms = args[1];
      if (ms === 1000 || ms === 2000) {
        delays.push(ms);
        args[1] = 0;
      }
      return Reflect.apply(schedule, receiver, args);
    },
  });
  vi.spyOn(globalThis, "setTimeout").mockImplementation(clock);
  return delays;
}

const primaryLimit = (resetInSeconds: number, status = 403) =>
  Response.json(
    { message: "API rate limit exceeded for installation ID 1." },
    {
      status,
      headers: {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + resetInSeconds),
      },
    },
  );
const secondaryLimit = (status: number) =>
  Response.json(
    { message: "You have exceeded a secondary rate limit." },
    { status, headers: { "retry-after": "1", "x-ratelimit-remaining": "0" } },
  );
const graphqlLimit = () =>
  Response.json(
    { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] },
    { headers: primaryLimit(HOUR_S).headers },
  );
const getRepo = () => octokit().rest.repos.get({ owner: "acme", repo: "app" });
const failure = async (promise: Promise<unknown>): Promise<Error> => {
  const error = await promise.then(
    () => null,
    (cause: Error) => cause,
  );
  if (error === null) throw new Error("Expected a failure");
  return error;
};

test.each([403, 429])("a used-up limit sent as %i fails after one request", async (status) => {
  reply = () => primaryLimit(HOUR_S, status);
  const error = await failure(getRepo());
  expect(error).toBeInstanceOf(GitHubLimitError);
  expect(readableServerError(error, "fallback")).toMatch(
    /^GitHub's limit is used up\. Try again in 6[01] minutes\.$/,
  );
  expect(calls).toHaveLength(1);
});

test("a used-up GraphQL limit fails after one request", async () => {
  reply = graphqlLimit;
  const error = await failure(octokit().graphql("query { viewer { login } }"));
  expect(error).toBeInstanceOf(GitHubLimitError);
  expect(calls).toHaveLength(1);
});

test("a limit that resets in seconds is waited out", async () => {
  setSystemTime(new Date());
  const delays = recordRetryDelays();
  reply = () => (calls.length === 1 ? primaryLimit(1) : Response.json({ id: 7 }));
  expect((await getRepo()).data.id).toBe(7);
  expect(delays).toEqual([2000]);
  expect(calls).toHaveLength(2);
});

test("a secondary limit is retried once, then keeps GitHub's own error", async () => {
  const delays = recordRetryDelays();
  reply = () => (calls.length === 1 ? secondaryLimit(403) : Response.json({ id: 7 }));
  expect((await getRepo()).data.id).toBe(7);
  expect(calls).toHaveLength(2);

  calls = [];
  reply = () => secondaryLimit(403);
  const error = await failure(getRepo());
  expect(error).not.toBeInstanceOf(GitHubLimitError);
  expect(error).toMatchObject({ status: 403 });
  expect(delays).toEqual([1000, 1000]);
  expect(calls).toHaveLength(2);
});

test("a missing repo on the last allowed request is still a 404", async () => {
  reply = () =>
    Response.json(
      { message: "Not Found" },
      { status: 404, headers: { "x-ratelimit-remaining": "0" } },
    );
  expect(await failure(getRepo())).toMatchObject({ status: 404 });
});

async function pullRequest() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "app",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix it",
      status: "closed",
    });
    const pullRequestId = await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: "https://github.com/acme/app/pull/1",
      prNumber: 1,
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      watch: { ...newPrWatch(Date.now()), headSha: "sha1" },
      autoMerge: { kind: "merging", headSha: "sha1", startedAt: Date.now() },
      createdAt: 0,
      updatedAt: 0,
    });
    return { repoId, pullRequestId };
  });
  const row = () => t.run((ctx) => ctx.db.get(ids.pullRequestId));
  return { t, row, ...ids };
}

const pull = {
  number: 1,
  title: "Fix it",
  state: "open",
  draft: false,
  changed_files: 1,
  head: { sha: "sha1", ref: "eva/fix" },
  base: { ref: "main", repo: { default_branch: "main" } },
  labels: [],
};
const greenPull = {
  data: {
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
                        name: "test",
                        status: "COMPLETED",
                        conclusion: "SUCCESS",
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
  },
};

test(
  "a limit hit by the merge call frees the claim instead of holding the PR",
  async () => {
    const { t, row, pullRequestId } = await pullRequest();
    reply = (path) => {
      if (path === "/graphql") return Response.json(greenPull);
      if (path.endsWith("/merge")) return primaryLimit(HOUR_S);
      if (path.endsWith("/files")) {
        return Response.json([
          { filename: "src/a.ts", status: "modified", additions: 1, deletions: 0, changes: 1, patch: "+a" },
        ]);
      }
      return Response.json(pull);
    };
    await t.action(internal._pullRequests.autoMergeAction.merge, {
      pullRequestId,
      headSha: "sha1",
      owner: "acme",
      name: "app",
      installationId: 1,
      prNumber: 1,
    });
    await Bun.sleep(1);
    await t.finishInProgressScheduledFunctions();
    expect(calls.filter((call) => call.endsWith("/merge"))).toHaveLength(1);
    expect((await row())?.autoMerge).toBeUndefined();
  },
  TIMEOUT_MS,
);

test(
  "a limit during a PR check keeps the watch and checks again after the reset",
  async () => {
    const { t, row, pullRequestId } = await pullRequest();
    const checkAt = Date.now();
    await t.run(async (ctx) => {
      const watch = {
        ...newPrWatch(checkAt),
        headSha: "sha1",
        checkAt,
        unreadableSince: checkAt - PR_WATCH_UNREADABLE_MS,
      };
      await ctx.db.patch(pullRequestId, { watch });
    });
    reply = graphqlLimit;
    await t.action(internal._pullRequests.watchCheck.check, { pullRequestId, checkAt });
    const watch = (await row())?.watch;
    expect(watch?.checkingSince).toBeUndefined();
    expect(watch?.unreadableSince).toBeUndefined();
    expect(watch?.checkAt).toBeGreaterThanOrEqual(checkAt + (HOUR_S - 1) * 1000);
  },
  TIMEOUT_MS,
);

test.each([
  "/pulls/1/reviews",
  "/pulls/1/commits",
  "/commits/sha1/check-runs",
  "/commits/sha1/status",
])("the overview fails when the limit stops %s", async (limited) => {
  const { t, repoId } = await pullRequest();
  reply = (path) => {
    if (path.endsWith(limited)) return primaryLimit(HOUR_S);
    if (path === "/graphql") return Response.json({ data: { repository: null } });
    if (path.endsWith("/pulls/1")) return Response.json(pull);
    return Response.json([]);
  };
  const error = await failure(
    t.action(internal._github.prOverview.fetchPullRequestOverview, { repoId, prNumber: 1 }),
  );
  expect(error.message).toContain("GitHub's limit is used up");
});

test("a limit is not read as a repo without apps, which the sync would delete", async () => {
  const { detectAppsForRepo } = await import("../convex/_github/helpers");
  reply = () => primaryLimit(HOUR_S);
  expect(await failure(detectAppsForRepo(octokit(), "acme", "app"))).toBeInstanceOf(
    GitHubLimitError,
  );
});

test("PR creation shows the limit at once", async () => {
  const { createPullRequestWithGitHub } = await import(
    "../convex/_github/pullRequestWrite"
  );
  reply = (path) =>
    path.includes("/compare/") ? primaryLimit(HOUR_S) : Response.json([]);
  const error = await failure(
    createPullRequestWithGitHub({
      installationId: 1,
      repoOwner: "acme",
      repoName: "app",
      branchName: "eva/fix",
      title: "Fix it",
      body: "",
      labels: [],
    }),
  );
  expect(error).toBeInstanceOf(GitHubLimitError);
  expect(calls.filter((call) => call.includes("/compare/"))).toHaveLength(1);
});
