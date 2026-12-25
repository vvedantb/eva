import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import schema from "../convex/schema";
import type { SandboxHandle } from "../convex/_sandbox/provider";
import { EVA_ENV_FILE, RUNTIME_ENV } from "../convex/_sandbox/vercelEnvFile";
import { HELPER_CONFIG_PATH } from "../convex/_sandbox_runtime/gitCredentials";
import { restoreRuntimeCredentials } from "../convex/_sandbox_runtime/git";
import { internalAction } from "../convex/_generated/server";
import { encryptValue } from "../convex/encryption";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const SANDBOX_ID = "sbx-restore";
const HELPER = "/home/eva/.local/bin/git-credential-eva";
const GH_SHIM = "/home/eva/.local/bin/gh";
const ENV_FILES = [RUNTIME_ENV, EVA_ENV_FILE];
const ALL_FILES = [...ENV_FILES, HELPER, HELPER_CONFIG_PATH, GH_SHIM];
const CALL_MS = 15;

type Step = { name: string; startedAt: number; endedAt: number };

function fakeSandbox(failing?: string) {
  const steps: Step[] = [];
  let clock = 0;
  const call = async (name: string): Promise<void> => {
    const step: Step = { name, startedAt: clock++, endedAt: Infinity };
    steps.push(step);
    await Bun.sleep(CALL_MS);
    if (name === failing) throw new Error(`failed: ${name}`);
    step.endedAt = clock++;
  };
  const outOfScope = (member: string): never => {
    throw new Error(`fake sandbox: ${member} is out of scope for this test`);
  };
  const handle: SandboxHandle = {
    id: SANDBOX_ID,
    state: "running",
    errorReason: null,
    classifyForReconcile: () => Promise.resolve("alive"),
    exec: async (cmd) => {
      await call(cmd.includes("git config") ? "configure" : "directory");
      return { exitCode: 0, output: "" };
    },
    writeFile: (path) => call(path),
    execDetached: () => outOfScope("execDetached"),
    start: () => outOfScope("start"),
    stop: () => outOfScope("stop"),
    archive: () => outOfScope("archive"),
    extendTimeout: () => outOfScope("extendTimeout"),
    delete: () => outOfScope("delete"),
    refresh: () => outOfScope("refresh"),
    previewUrl: () => outOfScope("previewUrl"),
    createSnapshot: () => outOfScope("createSnapshot"),
    git: {
      branches: () => outOfScope("git.branches"),
      clone: () => outOfScope("git.clone"),
      checkoutBranch: () => outOfScope("git.checkoutBranch"),
    },
  };
  return { handle, steps, names: () => steps.map((step) => step.name) };
}

async function restore(opts: { failing?: string; ave?: boolean } = {}) {
  const sandbox = fakeSandbox(opts.failing);
  const t = convexTest(schema, {
    ...modules,
    "../convex/restoreFixture.ts": async () => ({
      run: internalAction({
        args: { repoId: v.id("githubRepos") },
        handler: (ctx, { repoId }) =>
          restoreRuntimeCredentials(ctx, sandbox.handle, repoId),
      }),
    }),
  });
  const repoId = await t.run(async ({ db }) => {
    const userId = await db.insert("users", {});
    const repoId = await db.insert("githubRepos", {
      owner: "acme",
      name: "app",
      installationId: 1,
      connectedBy: userId,
    });
    const value = await encryptValue("test");
    await db.insert("repoEnvVars", {
      repoId,
      vars: ["VERCEL_TOKEN", "VERCEL_TEAM_ID", "VERCEL_PROJECT_ID"].map(
        (key) => ({ key, value }),
      ),
      updatedAt: 0,
    });
    if (opts.ave) {
      const aveThreadOf = await db.insert("aveThreads", {
        userId,
        updatedAt: 0,
      });
      await insertStandaloneSession(db, {
        repoId,
        userId,
        title: "Ave",
        status: "active",
        sandboxId: SANDBOX_ID,
        aveThreadOf,
      });
    }
    return repoId;
  });
  const error = await t
    .action(
      makeFunctionReference<"action", { repoId: typeof repoId }, void>(
        "restoreFixture:run",
      ),
      { repoId },
    )
    .then(
      () => null,
      (reason) => String(reason),
    );
  const credentials = await t.run(({ db }) =>
    db.query("sandboxGitCredentials").collect(),
  );
  return { ...sandbox, error, credentials };
}

beforeEach(() => {
  stubEnv("ENCRYPTION_KEY", "ab".repeat(32));
  stubEnv("CONVEX_CLOUD_URL", "https://example.convex.cloud");
});

afterEach(unstubAllEnvs);

describe("restoreRuntimeCredentials", () => {
  test("checks the directory, writes every file at once, then configures git", async () => {
    const { steps, names, error, credentials } = await restore();

    expect(error).toBeNull();
    expect(credentials).toHaveLength(1);
    expect(names()[0]).toBe("directory");
    expect(names().at(-1)).toBe("configure");
    const writes = steps.slice(1, -1);
    expect(writes.map((step) => step.name).sort()).toEqual(
      [...ALL_FILES].sort(),
    );
    const firstStart = Math.min(...writes.map((step) => step.startedAt));
    const lastStart = Math.max(...writes.map((step) => step.startedAt));
    const firstEnd = Math.min(...writes.map((step) => step.endedAt));
    const lastEnd = Math.max(...writes.map((step) => step.endedAt));
    expect(steps[0].endedAt).toBeLessThan(firstStart);
    expect(lastStart).toBeLessThan(firstEnd);
    expect(steps[steps.length - 1].startedAt).toBeGreaterThan(lastEnd);
  });

  test("writes no secret when the memory-backed directory check fails", async () => {
    const { names, error, credentials } = await restore({
      failing: "directory",
    });

    expect(error).toContain("failed: directory");
    expect(names()).toEqual(["directory"]);
    expect(credentials).toEqual([]);
  });

  test.each(ALL_FILES)("fails before git is configured when %s fails", async (path) => {
    const { names, error } = await restore({ failing: path });

    expect(error).toContain(`failed: ${path}`);
    expect(names()).not.toContain("configure");
  });

  test("a sandbox that holds no repo gets no git credentials", async () => {
    const { names, error, credentials } = await restore({ ave: true });

    expect(error).toBeNull();
    expect(names().sort()).toEqual(["directory", ...ENV_FILES].sort());
    expect(credentials).toEqual([]);
  });
});
