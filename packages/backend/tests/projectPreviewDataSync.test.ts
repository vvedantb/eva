import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convexTest } from "convex-test";
import { afterEach, expect, mock, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { buildProjectBranchName } from "../convex/_git/branchNames";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import { modules } from "./_helpers/convexModules";
import { git, localGitSandboxHandle } from "./_helpers/localGitSandbox";

const OWNER = "evalucom";
const REPO = "preview-data-sync";
const SANDBOX_ID = "sbx-project-preview";
const STARTUP_COMMAND = "echo startup >> /tmp/startup-runs";
const SYNC_COMMAND = "git rev-parse HEAD >> /tmp/sync-runs";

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
  getSandboxHandle: async () =>
    localGitSandboxHandle({
      workspace: paths().workspace,
      remote: { url: `https://github.com/${OWNER}/${REPO}.git`, path: paths().origin },
      tmpDir: paths().sandboxTmp,
    }),
}));

afterEach(() => rmSync(root, { recursive: true, force: true }));

function evaConfig(sync: string[] | undefined): string {
  return JSON.stringify({
    version: 1,
    apps: [{ path: "", startup: [STARTUP_COMMAND], ...(sync ? { sync } : {}) }],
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

async function setUpPreview(sync: string[] | undefined) {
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
      owner: { kind: "projectPreview", projectId },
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
    ".eva/config.json": evaConfig(sync),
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
  return { started, branch, sync: runSync };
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
