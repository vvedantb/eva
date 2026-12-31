import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, mock, test, vi } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { buildProjectBranchName } from "../convex/_git/branchNames";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import { EVA_CONFIG_PATH } from "../convex/_evaConfig/config";
import { STARTUP_MARKER_PATH } from "../convex/_sandbox_runtime/startupMarker";
import { modules } from "./_helpers/convexModules";
import { git, localGitSandboxHandle } from "./_helpers/localGitSandbox";

const OWNER = "evalucom";
const REPO = "preview-data-sync";
const SANDBOX_ID = "sbx-project-preview";
const STARTUP_COMMAND = "echo startup >> /tmp/startup-runs";
const SYNC_COMMAND = "git rev-parse HEAD >> /tmp/sync-runs";
const SYNC_END_COMMAND = "echo end >> /tmp/sync-runs";
const duringSync = new Array<() => Promise<void>>();
const duringScriptWrite = new Array<() => Promise<unknown>>();
let failingRead: string | null = null;
let convexLaunch: { log: string; exit?: string } | null = null;

let root = "";
const paths = () => ({
  origin: join(root, "origin.git"),
  author: join(root, "author"),
  workspace: join(root, "sandbox"),
  sandboxTmp: join(root, "sandbox-tmp"),
});

const actualHelpers = { ...Helpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...actualHelpers,
  getSandboxHandle: async () => {
    const handle = localGitSandboxHandle({
      workspace: paths().workspace,
      remote: { url: `https://github.com/${OWNER}/${REPO}.git`, path: paths().origin },
      tmpDir: paths().sandboxTmp,
    });
    const run = handle.exec.bind(handle);
    handle.exec = async (command, options) => {
      if (failingRead !== null && command.startsWith(`cat ${failingRead}`)) {
        throw new Error("exec timed out");
      }
      if (convexLaunch !== null && command.includes("9>/tmp/bg-0.lock")) {
        writeFileSync(join(paths().sandboxTmp, "bg-0.log"), convexLaunch.log);
        if (convexLaunch.exit !== undefined) {
          writeFileSync(join(paths().sandboxTmp, "bg-0.exit"), convexLaunch.exit);
        }
        return { exitCode: 0, output: "" };
      }
      if (command.includes(SYNC_END_COMMAND)) await duringSync.splice(0)[0]?.();
      return await run(command, options);
    };
    const write = handle.writeFile.bind(handle);
    handle.writeFile = async (path, content) => {
      await duringScriptWrite.splice(0)[0]?.();
      await write(path, content);
    };
    return handle;
  },
}));

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout"] }));
afterEach(() => {
  vi.useRealTimers();
  duringSync.length = 0;
  duringScriptWrite.length = 0;
  failingRead = null;
  convexLaunch = null;
  rmSync(root, { recursive: true, force: true });
});

function evaConfig(sync: string[] | undefined, background: string[]): string {
  return JSON.stringify({
    version: 1,
    apps: [{ path: "", startup: [STARTUP_COMMAND], background, ...(sync ? { sync } : {}) }],
  });
}

function commit(subject: string, files: Record<string, string>): string {
  const { author } = paths();
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(author, file, ".."), { recursive: true });
    writeFileSync(join(author, file), content);
  }
  git(author, "add", "-A");
  git(author, "commit", "-q", "-m", subject);
  git(author, "push", "-q", "origin", "HEAD");
  return git(author, "rev-parse", "HEAD");
}

const runs = (name: string): string[] => {
  try {
    return readFileSync(join(paths().sandboxTmp, name), "utf8").trim().split("\n");
  } catch {
    return [];
  }
};

async function setUpPreview(sync: string[] | undefined, background: string[] = []) {
  root = mkdtempSync(join(tmpdir(), "eva-preview-data-sync-"));
  const t = convexTest(schema, modules);
  const { projectId, sessionId, repoId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|data-sync" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: OWNER,
      name: REPO,
      installationId: 1,
      connectedBy: userId,
      startupCommands: [STARTUP_COMMAND],
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Data sync",
      rawInput: "data sync",
      numId: 1,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Data sync (preview)",
      previewOf: projectId,
      status: "active",
      sandboxId: SANDBOX_ID,
      branchName: buildProjectBranchName(projectId),
      baseBranch: "main",
    });
    return { projectId, sessionId, repoId };
  });
  const branch = buildProjectBranchName(projectId);
  const { origin, author, workspace, sandboxTmp } = paths();
  git(root, "init", "-q", "--bare", origin);
  mkdirSync(author);
  git(author, "init", "-q", "-b", branch);
  git(author, "remote", "add", "origin", origin);
  const started = commit("base", {
    "README.md": "base\n",
    ".eva/config.json": evaConfig(sync, background),
  });
  git(root, "clone", "-q", "-b", branch, origin, workspace);
  mkdirSync(sandboxTmp);

  let attempt = 0;
  const runSync = async () => {
    attempt += 1;
    await t.run((ctx) =>
      ctx.db.patch(projectId, {
        preview: { kind: "syncing", attempt, startedAt: Date.now() },
      }),
    );
    await t.action(internal._projects.previewSync.syncProjectPreview, {
      projectId,
      attempt,
      mode: "pull",
      sessionId,
      sandboxId: SANDBOX_ID,
      repoId,
      branch,
    });
    return (await t.run((ctx) => ctx.db.get(projectId)))?.preview;
  };
  const runWaiting = async () => {
    const waiting = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((job) => job.name.includes("syncProjectPreview"))
        .map((job) => job.args[0]),
    );
    for (const args of waiting) {
      await t.action(internal._projects.previewSync.syncProjectPreview, args);
    }
    return (await t.run((ctx) => ctx.db.get(projectId)))?.preview;
  };
  const restartThenPush = async () => {
    await t.mutation(internal._projects.preview.restartPreviewForCoordinator, { projectId });
    await t.mutation(internal.githubWebhook.handlePushToProjectBranch, {
      owner: OWNER,
      name: REPO,
      branch,
    });
    return await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect())
        .filter((job) => job.name.includes("syncProjectPreview"))
        .map((job) => job.args[0].mode),
    );
  };
  const runStartup = () =>
    t.action(internal.sandbox.runStartupCommands, { sandboxId: SANDBOX_ID, repoId });
  const launchBackground = (onlyRestartDead: boolean) =>
    t.action(internal.sandbox.runBackgroundCommands, {
      sandboxId: SANDBOX_ID,
      repoId,
      onlyRestartDead,
    });
  return { launchBackground, started, branch, sync: runSync, runWaiting, restartThenPush, runStartup };
}

test("a sync that moves the commit runs the sync commands and never the startup commands", async () => {
  const preview = await setUpPreview([SYNC_COMMAND]);

  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: preview.started });
  expect(runs("sync-runs")).toEqual([]);

  const merged = commit("merged task", { "db/seed.sql": "insert\n" });
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: merged });
  expect(runs("sync-runs")).toEqual([merged]);

  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: merged });
  expect(runs("sync-runs")).toEqual([merged]);

  const whileAsleep = commit("merged while asleep", { "app/models.py": "x\n" });
  const { workspace } = paths();
  git(workspace, "fetch", "-q", "origin");
  git(workspace, "checkout", "-q", "-f", "-B", preview.branch, `origin/${preview.branch}`);
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: whileAsleep });
  expect(runs("sync-runs")).toEqual([merged, whileAsleep]);

  expect(runs("startup-runs")).toEqual([]);
}, 60_000);

test("without sync commands a moved commit runs no data commands", async () => {
  const preview = await setUpPreview(undefined);
  await preview.sync();
  const merged = commit("new schema", { "convex/schema.ts": "x\n" });
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: merged });
  expect(runs("sync-runs")).toEqual([]);
  expect(runs("startup-runs")).toEqual([]);
}, 60_000);

test("a failing sync command fails the preview with its output", async () => {
  const preview = await setUpPreview(["echo migration broke && exit 3", SYNC_COMMAND]);
  await preview.sync();
  const merged = commit("bad migration", { "app/migrations/0002.py": "x\n" });
  expect(await preview.sync()).toMatchObject({
    kind: "failed",
    commit: merged,
    logTail: expect.stringContaining("migration broke"),
  });
  expect(runs("sync-runs")).toEqual([]);
}, 60_000);

test("a second merge waits until the sync commands of the first one end", async () => {
  const preview = await setUpPreview([SYNC_COMMAND, SYNC_END_COMMAND]);
  await preview.sync();

  const first = commit("first merge", { "db/1.sql": "x\n" });
  let second = "";
  duringSync.push(async () => {
    second = commit("second merge", { "db/2.sql": "x\n" });
    await preview.sync();
  });
  await preview.sync();
  expect(await preview.runWaiting()).toMatchObject({ kind: "ready", commit: second });
  expect(runs("sync-runs")).toEqual([first, "end", second, "end"]);
}, 60_000);

test("a push that replaces a restart still restarts", async () => {
  const preview = await setUpPreview(undefined);
  expect(await preview.restartThenPush()).toEqual(["restart", "restart"]);
}, 60_000);

test("a retry after the first ever sync failed still runs the sync commands", async () => {
  const preview = await setUpPreview([
    "test -e /tmp/database-up || (touch /tmp/database-up; exit 3)",
    SYNC_COMMAND,
  ]);
  const merged = commit("merged before the first sync", { "db/seed.sql": "x\n" });
  expect(await preview.sync()).toMatchObject({ kind: "failed", commit: merged });
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: merged });
  expect(runs("sync-runs")).toEqual([merged]);
}, 60_000);

test("startup commands that ran do not run again when the marker cannot be read", async () => {
  const preview = await setUpPreview(undefined);
  await preview.runStartup();
  expect(runs("startup-runs")).toEqual(["startup"]);

  failingRead = STARTUP_MARKER_PATH;
  expect(await preview.runStartup()).toMatchObject({
    ran: false,
    errors: [expect.stringContaining("exec timed out")],
  });
  expect(runs("startup-runs")).toEqual(["startup"]);
}, 60_000);

test("a sync that cannot read the config fails, and the retry runs the sync commands", async () => {
  const preview = await setUpPreview([SYNC_COMMAND]);
  await preview.sync();
  const merged = commit("merged task", { "db/seed.sql": "x\n" });
  failingRead = EVA_CONFIG_PATH;
  expect(await preview.sync()).toMatchObject({
    kind: "failed",
    logTail: expect.stringContaining("exec timed out"),
  });
  failingRead = null;
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: merged });
  expect(runs("sync-runs")).toEqual([merged]);
}, 60_000);

test("a repair that overlaps a relaunch leaves one copy of each background command", async () => {
  process.env.SANDBOX_SWAP_DISABLED = "1";
  const preview = await setUpPreview(undefined, [
    "echo $$ >> /tmp/started; exec sleep 60",
  ]);
  const alive = () =>
    runs("started").filter((pid) => {
      try {
        return readFileSync(`/proc/${pid}/cmdline`, "utf8").startsWith("sleep");
      } catch {
        return false;
      }
    });
  const waitForStarts = (count: number) => {
    const deadline = performance.now() + 10_000;
    while (performance.now() < deadline) {
      const pid = runs("started")[count - 1];
      if (pid && alive().includes(pid)) return;
      Bun.sleepSync(10);
    }
    throw new Error(`Background command ${count} did not start`);
  };
  try {
    await preview.launchBackground(false);
    waitForStarts(1);
    expect(alive()).toHaveLength(1);

    duringScriptWrite.push(() => preview.launchBackground(true));
    await preview.launchBackground(false);
    waitForStarts(2);
    expect(alive()).toHaveLength(1);
  } finally {
    for (const pid of alive()) process.kill(Number(pid));
    delete process.env.SANDBOX_SWAP_DISABLED;
  }
}, 60_000);

async function runTimersUntil<T>(work: Promise<T>, onTick: () => void): Promise<T> {
  let done = false;
  const settled = work.finally(() => {
    done = true;
  });
  while (!done) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    onTick();
    vi.advanceTimersByTime(1_000);
  }
  return await settled;
}

const CONVEX_COMMAND = "npx convex dev";
const RECORD_READY_COMMAND =
  "grep -c 'Convex functions ready' /tmp/bg-0.log >> /tmp/sync-runs";

test("the sync commands wait until the relaunched Convex backend has its functions", async () => {
  process.env.SANDBOX_SWAP_DISABLED = "1";
  try {
    const preview = await setUpPreview([RECORD_READY_COMMAND], [CONVEX_COMMAND]);
    await preview.sync();
    const merged = commit("new functions", { "convex/seed.ts": "x\n" });
    convexLaunch = { log: "Preparing Convex functions...\n" };
    let ticks = 0;
    const synced = await runTimersUntil(preview.sync(), () => {
      ticks += 1;
      if (ticks !== 200) return;
      expect(runs("sync-runs")).toEqual([]);
      writeFileSync(join(paths().sandboxTmp, "bg-0.log"), "Convex functions ready! (3s)\n");
    });
    expect(synced).toMatchObject({ kind: "ready", commit: merged });
    expect(runs("sync-runs")).toEqual(["1"]);
  } finally {
    delete process.env.SANDBOX_SWAP_DISABLED;
  }
}, 60_000);

test("a Convex backend that stops early fails the sync with its log and runs no sync command", async () => {
  process.env.SANDBOX_SWAP_DISABLED = "1";
  try {
    const preview = await setUpPreview([RECORD_READY_COMMAND], [CONVEX_COMMAND]);
    await preview.sync();
    commit("broken functions", { "convex/seed.ts": "x\n" });
    convexLaunch = { log: "Unable to push: schema is broken\n", exit: "1" };
    expect(await runTimersUntil(preview.sync(), () => {})).toMatchObject({
      kind: "failed",
      logTail: expect.stringContaining("schema is broken"),
    });
    expect(runs("sync-runs")).toEqual([]);
  } finally {
    delete process.env.SANDBOX_SWAP_DISABLED;
  }
}, 60_000);

test("a config that does not parse fails the sync, and the fix runs the sync commands", async () => {
  const preview = await setUpPreview([SYNC_COMMAND]);
  await preview.sync();
  commit("broken config", { [EVA_CONFIG_PATH]: '{ "version": 1, "apps": [' });
  expect(await preview.sync()).toMatchObject({
    kind: "failed",
    logTail: expect.stringContaining(EVA_CONFIG_PATH),
  });
  expect(runs("sync-runs")).toEqual([]);

  const fixed = commit("fixed config", { [EVA_CONFIG_PATH]: evaConfig([SYNC_COMMAND], []) });
  expect(await preview.sync()).toMatchObject({ kind: "ready", commit: fixed });
  expect(runs("sync-runs")).toEqual([fixed]);
}, 60_000);

test("a push that waits for an auth env var does not block the sync command that sets it", async () => {
  process.env.SANDBOX_SWAP_DISABLED = "1";
  try {
    const preview = await setUpPreview([SYNC_COMMAND], [CONVEX_COMMAND]);
    await preview.sync();
    const merged = commit("new auth env var", { "convex/auth.config.ts": "x\n" });
    convexLaunch = {
      log: "Environment variable CLERK_ISSUER is used in auth config file but its value was not set\n",
    };
    expect(await runTimersUntil(preview.sync(), () => {})).toMatchObject({
      kind: "ready",
      commit: merged,
    });
    expect(runs("sync-runs")).toEqual([merged]);
  } finally {
    delete process.env.SANDBOX_SWAP_DISABLED;
  }
}, 60_000);

test("the wait for Convex ends early enough to report its log after a slow start", async () => {
  process.env.SANDBOX_SWAP_DISABLED = "1";
  const realNow = Date.now;
  try {
    const preview = await setUpPreview([SYNC_COMMAND], [CONVEX_COMMAND]);
    await preview.sync();
    commit("slow install", { "convex/seed.ts": "x\n" });
    convexLaunch = { log: "Preparing Convex functions...\n" };
    const startedAt = realNow();
    let clock = startedAt;
    Date.now = () => clock;
    duringScriptWrite.push(async () => {
      clock += 5 * 60_000;
    });
    expect(
      await runTimersUntil(preview.sync(), () => {
        clock += 1_000;
      }),
    ).toMatchObject({
      kind: "failed",
      logTail: expect.stringContaining("Preparing Convex functions"),
    });
    expect(clock - startedAt).toBeLessThan(9 * 60_000);
    expect(runs("sync-runs")).toEqual([]);
  } finally {
    Date.now = realNow;
    delete process.env.SANDBOX_SWAP_DISABLED;
  }
}, 60_000);
