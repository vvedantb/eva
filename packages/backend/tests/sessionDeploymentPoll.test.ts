import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as GithubAuth from "../convex/githubAuth";
import { MAX_POLL_ATTEMPTS } from "../convex/_deployment/deploymentHelpers";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";
import { modules } from "./_helpers/convexModules";

const TIMEOUT_MS = 30_000;

const github = {
  deployments: vi.fn(),
  statuses: vi.fn(),
};

const actualGithubAuth = { ...GithubAuth };
mock.module("../convex/githubAuth", () => ({
  ...actualGithubAuth,
  getInstallationOctokit: async () => ({
    rest: {
      repos: {
        getBranch: async () => ({ data: { commit: { sha: "abc123" } } }),
        listDeployments: github.deployments,
        listDeploymentStatuses: github.statuses,
      },
    },
  }),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|deploy" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "vvedantb",
      name: "eva",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId,
      userId,
      title: "Deploy me",
      status: "active",
      numId: 1,
    });
    return { repoId, sessionId };
  });
  const target = {
    installationId: 1,
    repoOwner: "vvedantb",
    repoName: "eva",
    repoId: ids.repoId,
    branchName: "eva/deploy-me",
  };
  const track = () =>
    t.mutation(internal.sessionWorkflow.scheduleSessionDeploymentTracking, {
      sessionId: ids.sessionId,
      ...target,
    });
  const pollArgs = async (attempt: number) => {
    const jobs = await t.run(async (ctx) =>
      ctx.db.system.query("_scheduled_functions").collect(),
    );
    const job = jobs.at(-1);
    if (!job) throw new Error("no poll scheduled");
    return { ...job.args[0], attempt };
  };
  const session = () => t.run(async (ctx) => ctx.db.get(ids.sessionId));
  return { t, ...ids, target, track, pollArgs, session };
}

describe("session deployment polling", () => {
  test(
    "a poll chain that never finds a deployment clears queued at the end",
    async () => {
      const f = await fixture();
      github.deployments.mockResolvedValue({ data: [] });
      await f.track();
      expect((await f.session())?.deploymentStatus).toBe("queued");

      await f.t.action(
        internal.taskWorkflowActions.pollSessionDeploymentStatus,
        await f.pollArgs(MAX_POLL_ATTEMPTS),
      );
      expect((await f.session())?.deploymentStatus).toBeUndefined();
    },
    TIMEOUT_MS,
  );

  test(
    "an older poll chain cannot overwrite a newer push's status",
    async () => {
      const f = await fixture();
      github.deployments.mockResolvedValue({
        data: [{ id: 1, environment: "Preview" }],
      });
      github.statuses.mockResolvedValue({ data: [{ state: "failure" }] });

      await f.track();
      const oldChain = await f.pollArgs(3);
      await f.track();

      await f.t.action(
        internal.taskWorkflowActions.pollSessionDeploymentStatus,
        oldChain,
      );
      expect((await f.session())?.deploymentStatus).toBe("queued");

      await f.t.action(
        internal.taskWorkflowActions.pollSessionDeploymentStatus,
        await f.pollArgs(1),
      );
      expect((await f.session())?.deploymentStatus).toBe("error");
    },
    TIMEOUT_MS,
  );
});
