import { convexTest } from "convex-test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, mock, setSystemTime, test, vi } from "bun:test";
import { v } from "convex/values";
import { api, internal } from "../convex/_generated/api";
import { internalAction } from "../convex/_generated/server";
import type { Doc } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import {
  buildPrReviewMessage,
  buildPrReviewPrompt,
  isReviewedFile,
  parsePrReview,
} from "../convex/_prReview/prompt";
import { newPrWatch, PR_NO_CI_WAIT_MS } from "../convex/_pullRequests/watchEvaluate";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const PR_URL = "https://github.com/vvedantb/eva/pull/1";
const TIMEOUT_MS = 30_000;

type Check = { status: string; conclusion: string | null };
const github: { checks: Check[] } = { checks: [] };
const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => ({
    graphql: async () => ({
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
                      nodes: github.checks.map((check, index) => ({
                        __typename: "CheckRun",
                        name: `check-${index}`,
                        detailsUrl: null,
                        isRequired: true,
                        ...check,
                      })),
                    },
                  },
                },
              },
            ],
          },
        },
      },
    }),
    paginate: async () => [],
    rest: { pulls: {}, issues: {} },
  }),
}));

const passed: Check = { status: "COMPLETED", conclusion: "SUCCESS" };
const pending: Check = { status: "IN_PROGRESS", conclusion: null };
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

async function openPr(
  watch: Partial<NonNullable<Doc<"pullRequests">["watch"]>> = {},
  prReviewEnabled: boolean | undefined = true,
) {
  const wakes: string[] = [];
  const launches: Array<Record<string, string | boolean>> = [];
  const deleted: string[] = [];
  const stub = <T>(result: T, seen?: (args: Record<string, string>) => void) =>
    internalAction({
      args: v.any(),
      handler: async (_ctx, args) => {
        seen?.(args);
        return result;
      },
    });
  const t = convexTest(schema, {
    ...modules,
    "../convex/mcp/nodeActions.ts": async () => ({
      orchestratorSendMessage: stub(null, (args) => wakes.push(args.message)),
    }),
    "../convex/_github/prRecapService.ts": async () => ({
      checkProviderAuth: internalAction({
        args: v.any(),
        handler: async (_ctx, args) => ({ ok: args.model === "claude:opus", message: "" }),
      }),
    }),
    "../convex/_prReview/readDiff.ts": async () => ({
      readDiff: stub({ diffText: "+const total = sum / count;", changedLines: 9, truncated: false }),
    }),
    "../convex/sandbox.ts": async () => ({
      createOrResumeSandbox: stub({ sandboxId: "sbx-review", resumeFellBack: false }),
      fetchBaseBranch: stub(null),
      checkoutBaseBranch: stub(null),
      deleteSandbox: stub(null, (args) => deleted.push(args.sandboxId)),
      launchAgentTurn: internalAction({
        args: v.any(),
        handler: async (ctx, args) => {
          launches.push(args);
          await ctx.runMutation(internal.turns.openAgentTurnLease, {
            entityId: args.turnEntityId,
            streamingEntityId: args.streamingEntityId,
            sandboxId: args.sandboxId,
            repoId: args.repoId,
            workflowId: args.workflowId,
          });
        },
      }),
    }),
  });
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|ada" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
      prReviewEnabled,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Fix the login bug",
      status: "closed",
    });
    const pullRequestId = await ctx.db.insert("pullRequests", {
      repoId,
      prUrl: PR_URL,
      prNumber: 1,
      headBranch: "eva/session-1",
      state: "open",
      primary: true,
      origin: "eva",
      owner: { kind: "session", sessionId },
      watch: { ...newPrWatch(Date.now()), headSha: "sha1", ...watch },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    const chatId = await ctx.db.insert("sessionChats", { sessionId, repoId, userId });
    return { userId, repoId, sessionId, chatId, pullRequestId };
  });
  const reviews = () => t.run((ctx) => ctx.db.query("prReviews").collect());
  const checkAt = async () =>
    (await t.run((ctx) => ctx.db.get(ids.pullRequestId)))?.watch?.checkAt;
  const runDueCheck = async (checks: Check[]) => {
    github.checks = checks;
    await t.mutation(internal._pullRequests.watch.noteActivity, { prUrls: [PR_URL] });
    const due = await checkAt();
    if (due === undefined) throw new Error("No check is due");
    setSystemTime(due);
    await t.action(internal._pullRequests.watchCheck.check, {
      pullRequestId: ids.pullRequestId,
      checkAt: due,
    });
  };
  return { t, wakes, launches, deleted, ...ids, reviews, checkAt, runDueCheck };
}

const finding = {
  title: "Total is wrong for an empty basket",
  severity: "high" as const,
  file: "src/basket.ts",
  line: 12,
  failure: "An empty basket shows NaN.",
  evidence: "src/basket.ts:12 divides by the item count.",
};

test(
  "a PR gets one review, when its checks first pass",
  async () => {
    const pr = await openPr();
    await pr.runDueCheck([passed, pending]);
    expect(await pr.reviews()).toEqual([]);

    await pr.runDueCheck([passed, passed]);
    expect(await pr.reviews()).toMatchObject([
      { prUrl: PR_URL, headSha: "sha1", state: { kind: "running" } },
    ]);

    await pr.runDueCheck([passed, pending]);
    await pr.runDueCheck([passed, passed]);
    expect(await pr.reviews()).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "a repo reviews no PR until a person turns reviews on",
  async () => {
    const pr = await openPr({}, false);
    await pr.t.run((ctx) => ctx.db.patch(pr.repoId, { prReviewEnabled: undefined }));
    await pr.runDueCheck([passed]);
    expect(await pr.reviews()).toEqual([]);

    await pr.t
      .withIdentity({ subject: "clerk|ada" })
      .mutation(api.githubRepos.updateConfig, { repoId: pr.repoId, prReviewEnabled: true });
    await pr.runDueCheck([pending]);
    await pr.runDueCheck([passed]);
    expect(await pr.reviews()).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "a PR that was already green when Eva started to review PRs gets no review",
  async () => {
    const pr = await openPr({ ciState: "green" });
    await pr.runDueCheck([passed]);
    expect(await pr.reviews()).toEqual([]);
  },
  TIMEOUT_MS,
);

test(
  "a PR with no checks is reviewed after the wait, and activity still brings a check forward",
  async () => {
    const pr = await openPr();
    const openedAt = Date.now();
    await pr.runDueCheck([]);
    expect(await pr.reviews()).toEqual([]);
    expect(await pr.checkAt()).toBe(openedAt + PR_NO_CI_WAIT_MS);

    await pr.runDueCheck([]);
    expect(Date.now()).toBeLessThan(openedAt + PR_NO_CI_WAIT_MS);
    const due = await pr.checkAt();
    if (due === undefined) throw new Error("The wait was lost");
    setSystemTime(due);
    await pr.t.action(internal._pullRequests.watchCheck.check, {
      pullRequestId: pr.pullRequestId,
      checkAt: due,
    });
    expect(await pr.reviews()).toHaveLength(1);
  },
  TIMEOUT_MS,
);

test(
  "the reviewer gets the requests, not Eva's replies or automatic updates",
  async () => {
    const pr = await openPr();
    const { reviewId, chatId } = await pr.t.run(async (ctx) => {
      const chatId = pr.chatId;
      const say = (row: Pick<Doc<"messages">, "role" | "content"> & Partial<Doc<"messages">>) =>
        ctx.db.insert("messages", { parentId: chatId, timestamp: Date.now(), ...row });
      await say({ role: "user", content: "Show the basket total" });
      await say({ role: "assistant", content: "I am sure it works" });
      await say({ role: "user", content: "CI failed", systemSender: { kind: "prCheck" } });
      await say({
        role: "user",
        content: "Brief from the coordinator",
        sentViaOrchestrator: true,
        systemSender: { kind: "agent", name: "Shop" },
      });
      await ctx.db.patch(chatId, { lastModel: "claude:sonnet" });
      const reviewId = await ctx.db.insert("prReviews", {
        repoId: pr.repoId,
        pullRequestId: pr.pullRequestId,
        prUrl: PR_URL,
        headSha: "sha1",
        state: { kind: "running" },
        createdAt: 0,
      });
      return { reviewId, chatId };
    });
    const context = await pr.t.query(internal._prReview.functions.getContext, { reviewId });
    expect(context?.requests).toEqual(["Show the basket total", "Brief from the coordinator"]);
    expect(context?.reviewers.map((reviewer) => reviewer.model)).toEqual([
      "cursor:grok-4.7",
      "claude:opus",
    ]);

    await pr.t.run((ctx) => ctx.db.patch(chatId, { lastModel: "cursor:grok-4.7" }));
    const other = await pr.t.query(internal._prReview.functions.getContext, { reviewId });
    expect(other?.reviewers[0]?.model).toBe("claude:opus");
  },
  TIMEOUT_MS,
);

test(
  "only the author's chat settles a review, and the counts must match the findings",
  async () => {
    const pr = await openPr();
    const reviewId = await pr.t.run((ctx) =>
      ctx.db.insert("prReviews", {
        repoId: pr.repoId,
        pullRequestId: pr.pullRequestId,
        prUrl: PR_URL,
        headSha: "sha1",
        state: { kind: "reported", findings: [finding, finding], at: 0 },
        createdAt: 0,
      }),
    );
    const settle = (id: string, confirmed: number, rejected: number) =>
      pr.t.mutation(internal._prReview.functions.settle, {
        kind: "session",
        id,
        prUrl: PR_URL,
        confirmed,
        rejected,
      });
    expect(await settle("another-chat", 1, 1)).toMatchObject({ ok: false });
    expect(await settle(pr.sessionId, 1, 0)).toMatchObject({ ok: false });
    expect(await settle(pr.sessionId, 1, 1)).toEqual({ ok: true });
    expect((await pr.t.run((ctx) => ctx.db.get(reviewId)))?.state).toMatchObject({
      kind: "settled",
      confirmed: 1,
      rejected: 1,
    });
  },
  TIMEOUT_MS,
);

test(
  "the review runs read-only on the PR branch and its findings reach the author once",
  async () => {
    const pr = await openPr();
    await pr.runDueCheck([passed]);
    const settleJobs = async (done: () => boolean) => {
      for (let round = 0; round < 60 && !done(); round += 1) {
        vi.advanceTimersByTime(1_000);
        await pr.t.finishInProgressScheduledFunctions();
      }
      expect(done()).toBe(true);
    };
    await settleJobs(() => pr.launches.length === 1);
    expect(pr.launches[0]).toMatchObject({
      model: "claude:opus",
      readOnly: true,
      allowedTools: "Read,Glob,Grep",
    });
    expect(pr.launches[0]?.prompt).toContain("+const total = sum / count;");

    const turn = await pr.t.run((ctx) => ctx.db.query("turns").first());
    const entityId = (await pr.reviews())[0]?._id;
    if (!turn || !entityId) throw new Error("The review has no turn");
    await pr.t.withIdentity({ subject: "clerk|ada" }).mutation(api.agentJobs.handleCompletion, {
      entityId,
      turnId: turn._id,
      leaseGeneration: turn.leaseGeneration,
      success: true,
      result: `\`\`\`json\n${JSON.stringify({ findings: [finding] })}\n\`\`\``,
      error: null,
      activityLog: null,
    });
    await settleJobs(() => pr.deleted.length === 1);
    expect(pr.wakes).toHaveLength(1);
    expect(pr.wakes[0]).toContain(finding.failure);
    expect((await pr.reviews())[0]).toMatchObject({
      model: "claude:opus",
      state: { kind: "reported", findings: [finding] },
    });
  },
  TIMEOUT_MS,
);

test("the last JSON block gives the findings, worst first", () => {
  const low = { ...finding, severity: "low", title: "Minor", line: "n/a" };
  const reply = `Draft:\n\`\`\`json\n{"findings":[]}\n\`\`\`\nFinal:\n\`\`\`json\n${JSON.stringify({ requirements: [], findings: [low, finding] })}\n\`\`\``;
  expect(parsePrReview(reply)?.map((row) => [row.title, row.line])).toEqual([
    [finding.title, 12],
    ["Minor", null],
  ]);
  expect(parsePrReview("Looks good to me")).toBeNull();
  expect(parsePrReview("```json\n{ broken\n```")).toBeNull();
});

test("the author's own account of the change stays out of the review", () => {
  expect(isReviewedFile("internal/changelog/2026-12-24/fix.md")).toBe(false);
  expect(isReviewedFile("CHANGELOG.md")).toBe(false);
  expect(isReviewedFile("pnpm-lock.yaml")).toBe(false);
  expect(isReviewedFile("src/changelogView.tsx")).toBe(true);
  expect(
    buildPrReviewPrompt({ requests: [], diffText: "+x", truncated: true }),
  ).toContain("It is also cut");
});

test("a merged PR asks the author to report faults, not to push", () => {
  const base = { prNumber: 1, prUrl: PR_URL, headSha: "sha1sha1", findings: [finding] };
  expect(buildPrReviewMessage({ ...base, merged: false })).toContain("fix it and push");
  const merged = buildPrReviewMessage({ ...base, merged: true });
  expect(merged).toContain("change no code");
  expect(merged).not.toContain("fix it and push");
});
