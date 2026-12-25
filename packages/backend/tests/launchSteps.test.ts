import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { getFunctionName } from "convex/server";
import type { GenericActionCtx } from "convex/server";
import { exportJWK, generateKeyPair } from "jose";
import type { DataModel } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import type { SandboxHandle } from "../convex/_sandbox/provider";
import { signAndLaunchScript } from "../convex/_sandbox_runtime/helpers";
import { launchScript } from "../convex/_sandbox_runtime/launch";
import { sleep } from "../convex/_shared/async";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";

const RUNTIME_SCRIPT = /^\/dev\/shm\/.*\/launch-.*\.sh$/;
const PROMPT = "/tmp/design-prompt.txt";

let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

beforeEach(async () => {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  stubEnv("SANDBOX_JWT_PRIVATE_KEY", JSON.stringify(await exportJWK(privateKey)));
  stubEnv("MCP_INTERNAL_SECRET", "test-secret");
  stubEnv("CONVEX_CLOUD_URL", "https://example.convex.cloud");
  stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(null, { status: 503 }),
  );
});

afterEach(() => {
  fetchSpy.mockRestore();
  unstubAllEnvs();
});

function stepLog() {
  const events: string[] = [];
  return {
    events,
    at: (event: string) => {
      const index = events.indexOf(event);
      if (index < 0) throw new Error(`${event} missing from ${events.join(", ")}`);
      return index;
    },
    step: async <T>(name: string, run: () => Promise<T>): Promise<T> => {
      events.push(`${name} start`);
      const result = await run();
      events.push(`${name} end`);
      return result;
    },
  };
}

function fakeSandbox(failing?: "prompt upload" | "provider prep") {
  const { events, at, step } = stepLog();
  const files = new Set<string>();
  const outOfScope = (member: string): never => {
    throw new Error(`fake sandbox: ${member} is out of scope for this test`);
  };
  const execName = (cmd: string) => {
    if (cmd.includes("mkdir -p /dev/shm/")) return "mkdir";
    if (cmd.includes("npm install -g --prefix")) return "prep";
    if (cmd.startsWith("rm -f /tmp/run-design.pid")) return "clear";
    return "other";
  };
  const handle: SandboxHandle = {
    id: "sbx-launch-steps",
    state: "running",
    errorReason: null,
    classifyForReconcile: () => Promise.resolve("alive"),
    exec: (cmd) =>
      step(execName(cmd), async () => {
        const isPrep = execName(cmd) === "prep";
        await sleep(isPrep ? 20 : 1);
        if (isPrep && failing === "provider prep") {
          return { exitCode: 1, output: "provider prep failed" };
        }
        for (const path of cmd.startsWith("rm -f ") ? cmd.split(" ") : []) {
          files.delete(path);
        }
        return { exitCode: 0, output: "yes" };
      }),
    writeFile: (path) =>
      step(RUNTIME_SCRIPT.test(path) ? "script" : path, async () => {
        if (path === PROMPT && failing === "prompt upload") {
          throw new Error("prompt upload failed");
        }
        await sleep(20);
        files.add(path);
      }),
    execDetached: () => step("launch", async () => {}),
    refresh: () => outOfScope("refresh"),
    stop: () => outOfScope("stop"),
    start: () => outOfScope("start"),
    archive: () => outOfScope("archive"),
    extendTimeout: () => outOfScope("extendTimeout"),
    delete: () => outOfScope("delete"),
    previewUrl: () => outOfScope("previewUrl"),
    createSnapshot: () => outOfScope("createSnapshot"),
    git: {
      branches: () => outOfScope("git.branches"),
      clone: () => outOfScope("git.clone"),
      checkoutBranch: () => outOfScope("git.checkoutBranch"),
    },
  };
  return { handle, events, at, files };
}

const launch = (handle: SandboxHandle) =>
  launchScript(handle, "prompt", "chat:complete", "entityId", "token", "e1", {
    model: "claude-sonnet-5",
  });

test("the launch script is written during the uploads, after its directory", async () => {
  const { handle, at } = fakeSandbox();
  await launch(handle);

  expect(at("mkdir start")).toBeLessThan(at(`${PROMPT} end`));
  expect(at("mkdir end")).toBeLessThan(at("script start"));
  for (const step of ["script", "prep", PROMPT]) {
    expect(at(`${step} end`)).toBeLessThan(at("clear start"));
  }
  expect(at("clear end")).toBeLessThan(at("launch start"));
});

test.each(["prompt upload", "provider prep"] as const)(
  "a failed %s leaves no launch script behind and starts no runner",
  async (failing) => {
    const { handle, events, files } = fakeSandbox(failing);
    await expect(launch(handle)).rejects.toThrow(`${failing} failed`);

    expect(events).toContain("script end");
    expect([...files].filter((path) => RUNTIME_SCRIPT.test(path))).toEqual([]);
    expect(events).not.toContain("launch start");
  },
);

test("launch lookups run together, before the launch lock", async () => {
  const t = convexTest(schema, modules);
  const { userId, repoId } = await t.run(async (ctx) => ({
    userId: await ctx.db.insert("users", { clerkId: "clerk|launch" }),
    repoId: await ctx.db.insert("githubRepos", {
      owner: "eva",
      name: "launch-steps",
      installationId: 1,
    }),
  }));
  const { at, step } = stepLog();
  const outOfScope = (): never => {
    throw new Error("out of scope for this test");
  };
  const lookup = <T>(name: string, run: () => Promise<T>) =>
    step(name, () => sleep(20).then(run));
  const ctx: GenericActionCtx<DataModel> = {
    runQuery: (ref, ...args) =>
      lookup(getFunctionName(ref), () => t.query(ref, ...args)),
    runMutation: (ref, ...args) =>
      lookup(getFunctionName(ref), () => t.mutation(ref, ...args)),
    runAction: (ref, ...args) =>
      step(getFunctionName(ref), () => t.action(ref, ...args)),
    vectorSearch: outOfScope,
    auth: { getUserIdentity: outOfScope },
    scheduler: { runAfter: outOfScope, runAt: outOfScope, cancel: outOfScope },
    storage: {
      getUrl: outOfScope,
      getMetadata: outOfScope,
      generateUploadUrl: outOfScope,
      delete: outOfScope,
      get: outOfScope,
      store: outOfScope,
    },
  };
  await signAndLaunchScript(
    ctx,
    fakeSandbox().handle,
    userId,
    "prompt",
    "chat:complete",
    "entityId",
    "e1",
    repoId,
    { model: "claude-sonnet-5" },
  );

  const lookups = [
    "_connectors/repoSettings:getRepoConnectorSettings",
    "harnessSkills:issueReportToken",
    "repoSystemSkills:listStubsForLaunch",
  ];
  const firstEnd = Math.min(...lookups.map((name) => at(`${name} end`)));
  for (const name of lookups) {
    expect(at("sandboxJwt:mintSandboxSessionTokens end")).toBeLessThan(
      at(`${name} start`),
    );
    expect(at(`${name} start`)).toBeLessThan(firstEnd);
    expect(at(`${name} end`)).toBeLessThan(
      at("sandboxDaemon:claimDaemonLaunchLease start"),
    );
  }
});
