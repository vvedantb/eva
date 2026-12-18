import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { convexTest } from "convex-test";
import { afterAll, expect, mock, test } from "bun:test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { buildProjectBranchName } from "../convex/_git/branchNames";
import { computeStartupFingerprint } from "../convex/_evaConfig/config";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import { modules } from "./_helpers/convexModules";
import { git, localGitSandboxHandle } from "./_helpers/localGitSandbox";

const OWNER = "evalucom";
const REPO = "preview-reseed";
const SANDBOX_ID = "sbx-project-preview";
const SEED_COMMAND = "git rev-parse HEAD >> /tmp/seed-runs";

const root = mkdtempSync(join(tmpdir(), "eva-preview-reseed-"));
const origin = join(root, "origin.git");
const author = join(root, "author");
const workspace = join(root, "sandbox");
const sandboxTmp = join(root, "sandbox-tmp");

const actualHelpers = { ...Helpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...actualHelpers,
  getSandboxHandle: async () =>
    localGitSandboxHandle({
      workspace,
      remote: { url: `https://github.com/${OWNER}/${REPO}.git`, path: origin },
      tmpDir: sandboxTmp,
    }),
}));

afterAll(() => rmSync(root, { recursive: true, force: true }));

function commit(subject: string, file: string): string {
  mkdirSync(join(author, file, ".."), { recursive: true });
  writeFileSync(join(author, file), `${subject}\n`);
  git(author, "add", "-A");
  git(author, "commit", "-q", "-m", subject);
  git(author, "push", "-q", "origin", "HEAD");
  return git(author, "rev-parse", "HEAD");
}

const seedRuns = (): string[] => {
  try {
    return readFileSync(join(sandboxTmp, "seed-runs"), "utf8").trim().split("\n");
  } catch {
    return [];
  }
};

test("a preview sync re-seeds only when new commits touch seed, schema or migration files", async () => {
  const t = convexTest(schema, modules);
  const { projectId, sessionId, repoId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: "clerk|reseed" });
    const repoId = await ctx.db.insert("githubRepos", {
      owner: OWNER,
      name: REPO,
      installationId: 1,
      connectedBy: userId,
      startupCommands: [SEED_COMMAND],
    });
    const projectId = await ctx.db.insert("projects", {
      repoId,
      userId,
      title: "Reseed",
      rawInput: "reseed",
      numId: 1,
    });
    const sessionId = await ctx.db.insert("sessions", {
      repoId,
      userId,
      title: "Reseed (preview)",
      owner: { kind: "projectPreview", projectId },
      status: "active",
      sandboxId: SANDBOX_ID,
      branchName: buildProjectBranchName(projectId),
      baseBranch: "main",
    });
    return { projectId, sessionId, repoId };
  });
  const branch = buildProjectBranchName(projectId);

  git(root, "init", "-q", "--bare", origin);
  mkdirSync(author);
  git(author, "init", "-q", "-b", branch);
  git(author, "remote", "add", "origin", origin);
  const started = commit("base", "README.md");
  git(root, "clone", "-q", "-b", branch, origin, workspace);
  mkdirSync(sandboxTmp);
  writeFileSync(
    join(sandboxTmp, ".startup-commands-done"),
    computeStartupFingerprint([SEED_COMMAND]),
  );

  let attempt = 0;
  const sync = async () => {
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

  expect(await sync()).toMatchObject({ kind: "ready", commit: started });
  expect(seedRuns()).toEqual([]);

  const docsOnly = commit("docs", "docs/guide.md");
  expect(await sync()).toMatchObject({ kind: "ready", commit: docsOnly });
  expect(seedRuns()).toEqual([]);

  const newSeed = commit("more seed rows", "db/seed.sql");
  expect(await sync()).toMatchObject({ kind: "ready", commit: newSeed });
  expect(seedRuns()).toEqual([newSeed]);

  expect(await sync()).toMatchObject({ kind: "ready", commit: newSeed });
  expect(seedRuns()).toEqual([newSeed]);

  const migration = commit("add column", "app/migrations/0002_column.py");
  git(workspace, "fetch", "-q", "origin");
  git(workspace, "checkout", "-q", "-f", "-B", branch, `origin/${branch}`);
  expect(await sync()).toMatchObject({ kind: "ready", commit: migration });
  expect(seedRuns()).toEqual([newSeed, migration]);
}, 60_000);
