import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { formatEnvFile } from "../convex/_sandbox_runtime/envFile";
import { dependenciesInstalledCommand } from "../convex/_sandbox_runtime/git";
import { checkoutLinkedRepoBranch } from "../convex/_sandbox_runtime/linkedRepoBranch";
import { git, localGitSandboxHandle } from "./_helpers/localGitSandbox";
import { revertTargets } from "../convex/_sandbox_runtime/turnRevert";

describe("formatEnvFile", () => {
  test("returns an empty string for no vars", () => {
    expect(formatEnvFile({})).toBe("");
  });

  test("formats a single var as KEY='value'", () => {
    expect(formatEnvFile({ FOO: "bar" })).toBe("FOO='bar'\n");
  });

  test("formats multiple vars, one per line, in key order", () => {
    expect(formatEnvFile({ FOO: "bar", BAZ: "qux" })).toBe(
      "FOO='bar'\nBAZ='qux'\n",
    );
  });

  test("escapes embedded single quotes", () => {
    expect(formatEnvFile({ FOO: "it's a test" })).toBe(
      "FOO='it'\\''s a test'\n",
    );
  });

  test("leaves an empty value as an empty quoted string", () => {
    expect(formatEnvFile({ FOO: "" })).toBe("FOO=''\n");
  });
});

describe("checkoutLinkedRepoBranch", () => {
  const BRANCH = "eva/session-1";

  function clonedRepo(opts: { pushedWork: boolean }) {
    const root = mkdtempSync(join(tmpdir(), "linked-repo-"));
    const author = join(root, "author");
    const path = join(root, "clone");
    git(root, "init", "-q", "--bare", "-b", "main", "origin.git");
    git(root, "clone", "-q", "origin.git", "author");
    git(author, "checkout", "-q", "-B", "main");
    git(author, "commit", "-q", "--allow-empty", "-m", "base");
    git(author, "push", "-q", "origin", "main");
    if (opts.pushedWork) {
      git(author, "checkout", "-q", "-b", BRANCH);
      git(author, "commit", "-q", "--allow-empty", "-m", "earlier work");
      git(author, "push", "-q", "origin", BRANCH);
    }
    git(root, "clone", "-q", "origin.git", "clone");
    const checkout = () =>
      checkoutLinkedRepoBranch(localGitSandboxHandle({ workspace: root }), {
        path,
        branchName: BRANCH,
        baseBranch: "main",
      });
    const state = () => ({
      branch: git(path, "branch", "--show-current"),
      last: git(path, "log", "-1", "--format=%s"),
    });
    return { path, checkout, state };
  }

  test("a clone that was never checked out gets the work pushed earlier", async () => {
    const repo = clonedRepo({ pushedWork: true });
    await repo.checkout();
    expect(repo.state()).toEqual({ branch: BRANCH, last: "earlier work" });
  });

  test("a new branch starts from the base", async () => {
    const repo = clonedRepo({ pushedWork: false });
    await repo.checkout();
    expect(repo.state()).toEqual({ branch: BRANCH, last: "base" });
  });

  test("local commits that were never pushed are kept", async () => {
    const repo = clonedRepo({ pushedWork: true });
    await repo.checkout();
    git(repo.path, "commit", "-q", "--allow-empty", "-m", "local work");
    git(repo.path, "checkout", "-q", "main");
    await repo.checkout();
    expect(repo.state()).toEqual({ branch: BRANCH, last: "local work" });
  });
});

test("a dependency install that was cut off is not taken for a finished one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "linked-install-"));
  const sandbox = localGitSandboxHandle({ workspace: dir });
  const installed = async () =>
    (await sandbox.exec(dependenciesInstalledCommand(dir))).output.trim();
  mkdirSync(join(dir, "node_modules", "react"), { recursive: true });
  expect(await installed()).toBe("no");
  writeFileSync(join(dir, "node_modules", ".modules.yaml"), "");
  expect(await installed()).toBe("yes");
});

describe("revertTargets", () => {
  test("uses every repo the turn checkpointed when beforeShas exists", () => {
    expect(
      revertTargets({
        beforeSha: "primaryonly",
        beforeShas: [
          { path: "/tmp/repo", sha: "aaa" },
          { path: "/tmp/workspace/carepulse-api", sha: "bbb" },
        ],
      }),
    ).toEqual([
      { path: "/tmp/repo", sha: "aaa" },
      { path: "/tmp/workspace/carepulse-api", sha: "bbb" },
    ]);
  });

  test("falls back to the scalar beforeSha for the primary repo", () => {
    expect(revertTargets({ beforeSha: "aaa" })).toEqual([
      { path: undefined, sha: "aaa" },
    ]);
  });

  test("ignores an empty beforeShas array in favour of the scalar", () => {
    expect(revertTargets({ beforeSha: "aaa", beforeShas: [] })).toEqual([
      { path: undefined, sha: "aaa" },
    ]);
  });

  test("returns nothing when the turn recorded no sha at all", () => {
    expect(revertTargets({})).toEqual([]);
    expect(revertTargets({ beforeShas: [] })).toEqual([]);
  });
});
