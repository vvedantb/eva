import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Doc } from "../convex/_generated/dataModel";
import { parseRepoEvents } from "../convex/_automationEvents/events";
import { judgeBranchCi } from "../convex/_automationEvents/mainCi";
import { autoMergeBlocker } from "../convex/_pullRequests/autoMergeSafety";
import { newPrWatch } from "../convex/_pullRequests/watchEvaluate";
import type { ChangedFile } from "../convex/_github/mergeRisk";
import * as GithubAuth from "../convex/githubAuth";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;
const PR_URL = "https://github.com/acme/eva/pull/7";

const check = (name: string, conclusion: string | null) => ({
  id: 1,
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  html_url: null,
  output: { title: null, summary: null },
  app: { slug: "github-actions" },
});
type Check = ReturnType<typeof check>;

const changed = (filename: string, extra: Partial<ChangedFile> = {}): ChangedFile => ({
  filename,
  status: "modified",
  additions: 1,
  deletions: 1,
  patch: "@@ -1 +1 @@\n-const a = 1;\n+const a = 2;",
  ...extra,
});

const github: {
  commits: Array<{ sha: string; checks: Check[] }>;
  attempt: number;
  reruns: number[];
  files: ChangedFile[];
  prHead: string;
  prConclusion: string;
  merges: Array<{ sha: string; merge_method: string }>;
} = {
  commits: [],
  attempt: 1,
  reruns: [],
  files: [],
  prHead: "fix1",
  prConclusion: "SUCCESS",
  merges: [],
};

const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => ({
    paginate: async (list: (args: { ref: string }) => object[], args: { ref: string }) =>
      list(args),
    graphql: async () => ({
      repository: {
        pullRequest: {
          state: "OPEN",
          headRefOid: github.prHead,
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
                          conclusion: github.prConclusion,
                          detailsUrl: null,
                          isRequired: false,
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
    }),
    rest: {
      repos: { listCommits: async () => ({ data: github.commits }) },
      checks: {
        listForRef: ({ ref }: { ref: string }) =>
          github.commits.find(({ sha }) => sha === ref)?.checks ?? [],
      },
      actions: {
        listWorkflowRunsForRepo: async () => ({
          data: {
            workflow_runs: [
              { id: 55, conclusion: "failure", run_attempt: github.attempt },
              { id: 56, conclusion: "success", run_attempt: 1 },
            ],
          },
        }),
        reRunWorkflowFailedJobs: async ({ run_id }: { run_id: number }) => {
          github.reruns.push(run_id);
        },
        downloadJobLogsForWorkflowRun: async () => ({ data: "expected 1, got 2" }),
      },
      pulls: {
        get: async () => ({
          data: {
            draft: false,
            head: { sha: github.prHead },
            changed_files: github.files.length,
            base: { ref: "main", repo: { default_branch: "main" } },
          },
        }),
        listFiles: () => github.files,
        merge: async (args: { sha: string; merge_method: string }) => {
          github.merges.push({ sha: args.sha, merge_method: args.merge_method });
        },
      },
    },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(github, {
    commits: [
      { sha: "c2", checks: [check("test", "failure")] },
      { sha: "c1", checks: [check("test", "success")] },
    ],
    attempt: 1,
    reruns: [],
    files: [changed("src/total.ts")],
    prHead: "fix1",
    prConclusion: "SUCCESS",
    merges: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const suite = (overrides: object = {}) =>
  JSON.stringify({
    action: "completed",
    check_suite: {
      conclusion: "failure",
      head_sha: "c2",
      head_branch: "main",
      pull_requests: [],
      ...overrides,
    },
    repository: { name: "eva", owner: { login: "acme" }, default_branch: "main" },
  });

test("only a failed suite on the default branch is a red main", () => {
  expect(parseRepoEvents("check_suite", suite())).toEqual([
    { kind: "main_ci_failed", owner: "acme", name: "eva", branch: "main", headSha: "c2" },
  ]);
  expect(parseRepoEvents("check_suite", suite({ head_branch: "fix" }))).toEqual([]);
  expect(parseRepoEvents("check_suite", suite({ conclusion: "cancelled" }))).toEqual([]);
});

describe("judgeBranchCi", () => {
  const commit = (sha: string, ...checks: Check[]) => ({ sha, checks });

  test("a cancelled newer commit does not hide a failure", () => {
    expect(
      judgeBranchCi([
        commit("c3", check("test", "cancelled")),
        commit("c2", check("test", "failure"), check("lint", "success")),
        commit("c1", check("test", "success")),
      ]),
    ).toEqual({
      kind: "red",
      sha: "c2",
      failedChecks: ["test"],
      repeated: false,
      newerRunning: false,
    });
  });

  test("a newer pass of the same check is a recovery, a pass of another is not", () => {
    const red = commit("c2", check("test", "failure"));
    expect(judgeBranchCi([commit("c3", check("test", "success")), red]).kind).toBe("green");
    expect(judgeBranchCi([commit("c3", check("lint", "success")), red]).kind).toBe("red");
  });
});

describe("autoMergeBlocker", () => {
  test.each([
    "packages/backend/convex/schema.ts",
    "packages/backend/convex/_validators/tableFields.ts",
    "packages/backend/convex/dataMigrations.ts",
    "packages/backend/convex/_migrations/backfillNumIds.ts",
    ".github/workflows/ci.yml",
    "scripts/bench-apk.py",
    "scripts/compiler-check-baseline.json",
    "packages/backend/scripts/startup/bundles.mjs",
    ".oxlintrc.json",
    "knip.json",
  ])("a person merges a change to %s", (path) => {
    expect(autoMergeBlocker([changed("src/a.ts"), changed(path)])).toContain(path);
  });

  test("a limit, a skipped test, a deleted test or a hidden diff needs a person", () => {
    const patch = (line: string) => changed("src/a.test.ts", { patch: `@@ -1 +1 @@\n+${line}` });
    expect(autoMergeBlocker([patch("const budgetMs = 900;")])).not.toBeNull();
    expect(autoMergeBlocker([patch("test.skip('adds', () => {});")])).not.toBeNull();
    expect(autoMergeBlocker([changed("src/a.test.ts", { status: "removed" })])).not.toBeNull();
    expect(autoMergeBlocker([changed("src/a.ts", { patch: undefined })])).not.toBeNull();
    expect(
      autoMergeBlocker([changed("src/new.ts", { status: "renamed", previous_filename: "schema.ts" })]),
    ).not.toBeNull();
  });

  test("ordinary code and test fixes are safe", () => {
    expect(
      autoMergeBlocker([
        changed("src/total.ts"),
        changed("src/total.test.ts"),
        changed("src/Row.tsx", { patch: '@@ -1 +1 @@\n+<div className="items-baseline" />' }),
      ]),
    ).toBeNull();
  });
});

async function fixture(autoMerge = true) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|owner" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "eva",
      installationId: 1,
    });
    const automationId = await ctx.db.insert("automations", {
      repoId,
      systemKey: "main-ci-fix",
      title: "",
      description: "",
      cronSchedule: "",
      enabled: true,
      autoStartTasks: false,
      autoMerge,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
    return { userId, repoId, automationId };
  });
  const redMain = async () => {
    const [event] = parseRepoEvents("check_suite", suite());
    await t.mutation(internal._automationEvents.dispatch.dispatch, { event });
    const queued = await t.run((ctx) =>
      ctx.db
        .query("automationRuns")
        .withIndex("by_automation_and_status", (q) =>
          q.eq("automationId", ids.automationId).eq("status", "queued"),
        )
        .unique(),
    );
    if (!queued) throw new Error("expected a queued run");
    await t.action(internal._automationEvents.flush.flush, { runId: queued._id, event });
    const run = await t.run((ctx) => ctx.db.get(queued._id));
    if (!run) throw new Error("expected the run");
    return run;
  };
  const notifications = () => t.run((ctx) => ctx.db.query("notifications").collect());
  return { t, ...ids, redMain, notifications };
}

describe("a red main", () => {
  test(
    "gets one re-run first, then a fix session with the log",
    async () => {
      const { t, redMain } = await fixture();
      expect((await redMain()).createdSessionId).toBeUndefined();
      expect(github.reruns).toEqual([55]);

      github.attempt = 2;
      const { createdSessionId } = await redMain();
      expect(github.reruns).toEqual([55]);
      const fix = await t.run((ctx) => createdSessionId && ctx.db.get(createdSessionId));
      expect(fix?.title).toBe("Fix CI on main: test");
      expect(fix?.description).toContain("expected 1, got 2");
      expect((await redMain()).status).toBe("cancelled");
    },
    TIMEOUT_MS,
  );

  test(
    "waits for a newer commit unless the check failed twice in a row",
    async () => {
      const { redMain } = await fixture();
      github.commits.unshift({ sha: "c3", checks: [check("test", null)] });
      expect((await redMain()).status).toBe("cancelled");
      expect(github.reruns).toEqual([]);

      github.commits[2].checks = [check("test", "failure")];
      expect((await redMain()).createdSessionId).toBeDefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a commit that is not on the branch, as from a fork, starts nothing",
    async () => {
      const { redMain } = await fixture();
      github.commits = [{ sha: "c9", checks: [check("test", "failure")] }];
      expect((await redMain()).status).toBe("cancelled");
      expect(github.reruns).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "stops after two fixes for the same check and tells the owner once",
    async () => {
      const { t, redMain, notifications } = await fixture();
      github.attempt = 2;
      for (let fix = 0; fix < 2; fix++) {
        const { createdSessionId } = await redMain();
        if (!createdSessionId) throw new Error("expected a session");
        await t.run((ctx) => ctx.db.patch(createdSessionId, { workStatus: "done" }));
      }
      expect((await redMain()).status).toBe("error");
      expect((await redMain()).status).toBe("error");
      expect(await notifications()).toHaveLength(1);
    },
    TIMEOUT_MS,
  );
});

type ReviewState = Doc<"prReviews">["state"];

async function greenFixPr(options: { autoMerge?: boolean; review: ReviewState }) {
  const f = await fixture(options.autoMerge ?? true);
  const ids = await f.t.run(async (ctx) => {
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId: f.repoId,
      userId: f.userId,
      title: "Fix CI on main: test",
      status: "closed",
    });
    await ctx.db.insert("automationRuns", {
      automationId: f.automationId,
      repoId: f.repoId,
      status: "success",
      startedAt: 0,
      acknowledged: false,
      eventKind: "main_ci_failed",
      createdSessionId: sessionId,
    });
    const pullRequestId = await ctx.db.insert("pullRequests", {
      repoId: f.repoId,
      prUrl: PR_URL,
      prNumber: 7,
      state: "draft",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      watch: { ...newPrWatch(0), headSha: "fix1", ciState: "green" },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const reviewId = await ctx.db.insert("prReviews", {
      repoId: f.repoId,
      pullRequestId,
      prUrl: PR_URL,
      headSha: "fix1",
      state: options.review,
      createdAt: 0,
    });
    return { pullRequestId, reviewId };
  });
  const pr = () => f.t.run((ctx) => ctx.db.get(ids.pullRequestId));
  const checked = async () => {
    const watch = (await pr())?.watch;
    if (!watch) throw new Error("expected a watch");
    await f.t.mutation(internal._pullRequests.watch.recordCheck, {
      pullRequestId: ids.pullRequestId,
      claimed: watch,
      next: { ...watch, headSha: github.prHead },
    });
    const claim = (await pr())?.autoMerge;
    if (claim?.kind !== "merging") return;
    await f.t.action(internal._pullRequests.autoMergeAction.merge, {
      pullRequestId: ids.pullRequestId,
      headSha: claim.headSha,
      owner: "acme",
      name: "eva",
      installationId: 1,
      prNumber: 7,
    });
  };
  return { ...f, ...ids, pr, checked };
}

const clean: ReviewState = { kind: "clean", at: 0 };

describe("the merge of a green fix", () => {
  test(
    "a safe fix merges at the commit that passed",
    async () => {
      const { checked } = await greenFixPr({ review: clean });
      await checked();
      expect(github.merges).toEqual([{ sha: "fix1", merge_method: "squash" }]);
    },
    TIMEOUT_MS,
  );

  test(
    "it does nothing while the setting is off",
    async () => {
      const { checked } = await greenFixPr({ autoMerge: false, review: clean });
      await checked();
      expect(github.merges).toEqual([]);
    },
    TIMEOUT_MS,
  );

  test(
    "a fix to the schema waits for the owner, who hears about it once",
    async () => {
      github.files = [changed("convex/schema.ts")];
      const { checked, pr, notifications } = await greenFixPr({ review: clean });
      await checked();
      await checked();
      expect(github.merges).toEqual([]);
      expect((await pr())?.autoMerge?.kind).toBe("held");
      expect(await notifications()).toHaveLength(1);
    },
    TIMEOUT_MS,
  );

  test(
    "checks that turned red since the last look stop the merge",
    async () => {
      github.prConclusion = "FAILURE";
      const { checked, pr } = await greenFixPr({ review: clean });
      await checked();
      expect(github.merges).toEqual([]);
      expect((await pr())?.autoMerge).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "with reviews off, a fix that has no review waits for the owner, who hears about it once",
    async () => {
      const { t, repoId, reviewId, checked, pr, notifications } = await greenFixPr({ review: clean });
      await t.run(async (ctx) => {
        await ctx.db.delete(reviewId);
        await ctx.db.patch(repoId, { prReviewEnabled: undefined });
      });
      await checked();
      await checked();
      expect(github.merges).toEqual([]);
      expect((await pr())?.autoMerge?.kind).toBe("held");
      expect(await notifications()).toHaveLength(1);
    },
    TIMEOUT_MS,
  );

  test(
    "it waits for the review, and for a new commit when a finding was real",
    async () => {
      const { t, reviewId, checked } = await greenFixPr({ review: { kind: "running" } });
      await checked();
      expect(github.merges).toEqual([]);

      await t.run((ctx) =>
        ctx.db.patch(reviewId, {
          state: { kind: "settled", findings: [], confirmed: 1, rejected: 0, at: 0 },
        }),
      );
      await checked();
      expect(github.merges).toEqual([]);

      github.prHead = "fix2";
      await checked();
      expect(github.merges).toEqual([{ sha: "fix2", merge_method: "squash" }]);
    },
    TIMEOUT_MS,
  );
});
