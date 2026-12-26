import { convexTest } from "convex-test";
import presenceTest from "@convex-dev/presence/test";
import workflowTest from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as RuntimeExecution from "../convex/_sandbox_runtime/execution";
import * as RuntimeGit from "../convex/_sandbox_runtime/git";
import * as RuntimeHelpers from "../convex/_sandbox_runtime/helpers";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "./_helpers/sessions";

const TIMEOUT_MS = 30_000;

const boot = {
  ready: false,
  failsAfterEarlyReady: false,
  /** Whether the sandbox was ready, per daemon launch attempt. */
  launches: new Array<boolean>(),
};

const handle = {
  id: "sbx_cold",
  exec: async () => ({ exitCode: 0, output: "" }),
  execDetached: async () => {},
  writeFile: async () => {},
};

const realHelpers = { ...RuntimeHelpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...realHelpers,
  resolveSandboxClientOnly: async () => ({}),
  resolveSandboxContext: async () => ({ client: {}, sandboxEnvVars: {} }),
}));
const realExecution = { ...RuntimeExecution };
mock.module("../convex/_sandbox_runtime/execution", () => ({
  ...realExecution,
  prewarmSessionChatDaemon: async () => {
    boot.launches.push(boot.ready);
    return { prewarmed: boot.ready };
  },
}));
const realGit = { ...RuntimeGit };
mock.module("../convex/_sandbox_runtime/git", () => ({
  ...realGit,
  createSandboxAndPrepareRepo: async (
    ...args: [
      ctx: object,
      client: object,
      installationId: number,
      owner: string,
      name: string,
      envVars: object,
      lifecycle: object,
      snapshotName: string | undefined,
      onSandboxAcquired: (sandbox: typeof handle) => Promise<void>,
    ]
  ) => {
    const onSandboxAcquired = args[8];
    await onSandboxAcquired(handle);
    // Stands in for the clone and install that follow early-ready.
    await new Promise((resolve) => setTimeout(resolve, 200));
    boot.ready = true;
    return {
      sandbox: handle,
      usedSnapshot: false,
      dockerReady: boot.failsAfterEarlyReady
        ? Promise.reject(new Error("docker failed"))
        : Promise.resolve(true),
    };
  },
  checkoutSessionBranch: async () => {},
}));

beforeEach(() => {
  boot.ready = false;
  boot.failsAfterEarlyReady = false;
  boot.launches = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function coldStartWithStagedTurn() {
  const t = convexTest(schema, modules);
  presenceTest.register(t);
  workflowTest.register(t);
  const ids = await t.run(async (ctx) => {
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
      status: "starting",
      branchName: "eva/session-1",
    });
    await ctx.db.insert("sessionChats", {
      sessionId,
      repoId,
      userId,
      pendingTurn: {
        prompt: "Fix it",
        requestedAt: Date.now(),
        daemonLaunch: { userId },
      },
    });
    return { repoId, sessionId };
  });
  await t.action(internal.sandbox.startSessionSandbox, {
    sessionId: ids.sessionId,
    installationId: 1,
    repoOwner: "vvedantb",
    repoName: "eva",
    branchName: "eva/session-1",
    baseBranch: "main",
    repoId: ids.repoId,
  });
  return t.run((ctx) => ctx.db.get(ids.sessionId));
}

test(
  "a daemon launch that fails during a cold boot is retried once the sandbox is ready",
  async () => {
    const session = await coldStartWithStagedTurn();
    expect(boot.launches).toEqual([false, true]);
    expect(session?.status).toBe("active");
  },
  TIMEOUT_MS,
);

test(
  "a sandbox kept after a post-ready setup failure still gets the retry",
  async () => {
    boot.failsAfterEarlyReady = true;
    const session = await coldStartWithStagedTurn();
    expect(boot.launches).toEqual([false, true]);
    expect(session?.status).toBe("active");
  },
  TIMEOUT_MS,
);
