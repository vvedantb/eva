import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, jest, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import {
  DEPLOY_FIX_HOLD_MS,
  parseRepoEvents,
} from "../convex/_automationEvents/events";
import * as GithubAuth from "../convex/githubAuth";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;
const SHA = "0f5ad3bf8";
const EVALUCOM = "https://vercel.com/evalucom/eva/6AAJYEUUPcCD7Qv6n6Ymi6EygjaJ";
const VEDANTB = "https://vercel.com/vedantb/eva/6d15ondN7LpQJcmckMp8ZZwfZZiK";

const status = (state: string, target_url: string, description = "") => ({
  state,
  target_url,
  description,
  creator: { login: "vercel[bot]" },
});
const FAILED = status("failure", EVALUCOM, "Deployment has failed");
const OTHER_PROJECT_OK = status("success", VEDANTB);

const github = { head: SHA, statuses: [OTHER_PROJECT_OK, FAILED] };
const realGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...realGithubAuth,
  getInstallationOctokit: async () => ({
    paginate: async () => github.statuses,
    rest: {
      repos: {
        getBranch: async () => ({ data: { commit: { sha: github.head } } }),
        listCommitStatusesForRef: () => null,
      },
    },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  github.head = SHA;
  github.statuses = [OTHER_PROJECT_OK, FAILED];
});
afterEach(() => {
  vi.useRealTimers();
});

const webhook = (overrides: object = {}) =>
  JSON.stringify({
    sha: SHA,
    state: "failure",
    context: "Vercel – eva",
    target_url: EVALUCOM,
    description: "Deployment has failed",
    branches: [{ name: "main", commit: { sha: SHA } }],
    repository: {
      name: "eva",
      owner: { login: "acme" },
      default_branch: "main",
    },
    sender: { login: "vercel[bot]", type: "Bot" },
    ...overrides,
  });

describe("a Vercel status webhook", () => {
  test("a failed deploy of the default branch names its project and deployment", () => {
    expect(parseRepoEvents("status", webhook())).toEqual([
      {
        kind: "deploy_failed",
        owner: "acme",
        name: "eva",
        branch: "main",
        headSha: SHA,
        vercelTeam: "evalucom",
        vercelProject: "eva",
        deploymentId: "dpl_6AAJYEUUPcCD7Qv6n6Ymi6EygjaJ",
        deploymentUrl: EVALUCOM,
      },
    ]);
  });

  test.each([
    ["a success", { state: "success" }],
    ["a pending deploy", { state: "pending" }],
    ["a cancelled deploy", { description: "Deployment was canceled" }],
    ["a preview branch", { branches: [{ name: "fix", commit: { sha: SHA } }] }],
    ["an old commit", { branches: [{ name: "main", commit: { sha: "new" } }] }],
    ["another sender", { sender: { login: "mallory", type: "User" } }],
    ["another site", { target_url: "https://vercel.com.evil.dev/a/b/c" }],
  ])("%s starts nothing", (_name, overrides) => {
    expect(parseRepoEvents("status", webhook(overrides))).toEqual([]);
  });
});

async function fixture() {
  const t = convexTest(schema, modules);
  const automationId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|owner" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "acme",
      name: "eva",
      installationId: 1,
    });
    return await ctx.db.insert("automations", {
      repoId,
      systemKey: "deploy-failure-fix",
      trigger: { kind: "event", events: ["deploy_failed"] },
      title: "",
      description: "",
      cronSchedule: "",
      enabled: true,
      autoStartTasks: false,
      createdBy: userId,
      createdAt: 0,
      updatedAt: 0,
    });
  });
  const runs = () =>
    t.run((ctx) =>
      ctx.db
        .query("automationRuns")
        .withIndex("by_automation", (q) => q.eq("automationId", automationId))
        .collect(),
    );
  const failDeploy = async () => {
    const [event] = parseRepoEvents("status", webhook());
    await t.mutation(internal._automationEvents.dispatch.dispatch, { event });
    const queued = (await runs()).find((run) => run.status === "queued");
    if (!queued) throw new Error("expected a queued run");
    await t.action(internal._automationEvents.flush.flush, {
      runId: queued._id,
      event,
    });
    const run = await t.run((ctx) => ctx.db.get(queued._id));
    if (!run) throw new Error("expected the run");
    return run;
  };
  const session = (id: Id<"sessions"> | undefined) =>
    t.run((ctx) => (id === undefined ? null : ctx.db.get(id)));
  return { t, failDeploy, session };
}

describe("the deploy fix automation", () => {
  test(
    "a failure hidden behind another project's success still starts a fix",
    async () => {
      const { failDeploy, session } = await fixture();
      const run = await failDeploy();
      expect(run.status).toBe("success");
      const fix = await session(run.createdSessionId);
      expect(fix?.title).toBe("Fix failed deploy: evalucom/eva");
      expect(fix?.description).toContain("dpl_6AAJYEUUPcCD7Qv6n6Ymi6EygjaJ");
      expect(fix?.description).toContain("build log");
    },
    TIMEOUT_MS,
  );

  test.each([
    ["recovered", status("success", `${EVALUCOM}2`)],
    ["is running again", status("pending", `${EVALUCOM}2`)],
  ])(
    "a deploy that %s starts nothing",
    async (_name, newest) => {
      const { failDeploy } = await fixture();
      github.statuses = [newest, FAILED];
      const run = await failDeploy();
      expect(run.status).toBe("cancelled");
      expect(run.createdSessionId).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "a newer commit that also failed is the one to fix",
    async () => {
      const { failDeploy, session } = await fixture();
      github.head = "newer";
      github.statuses = [status("failure", `${EVALUCOM}2`)];
      const fix = await session((await failDeploy()).createdSessionId);
      expect(fix?.description).toContain("Commit: newer on main");
      expect(fix?.description).toContain(`${EVALUCOM}2`);
    },
    TIMEOUT_MS,
  );

  test(
    "an open fix holds back the next one until it is done or a day old",
    async () => {
      const { t, failDeploy } = await fixture();
      const first = await failDeploy();
      expect((await failDeploy()).status).toBe("cancelled");

      const firstFix = first.createdSessionId;
      if (!firstFix) throw new Error("expected a session");
      await t.run((ctx) => ctx.db.patch(firstFix, { workStatus: "done" }));
      expect((await failDeploy()).status).toBe("success");
      expect((await failDeploy()).status).toBe("cancelled");

      jest.setSystemTime(Date.now() + DEPLOY_FIX_HOLD_MS + 1);
      expect((await failDeploy()).status).toBe("success");
    },
    TIMEOUT_MS,
  );
});
