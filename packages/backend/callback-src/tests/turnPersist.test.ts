import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { execFileSync } from "child_process";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const CHAT = "eva/session-a";
let root = "";
let repo = "";

function sh(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

const originalConfig = { ...(await import("../config.js")) };
function useRepo(dir: string): void {
  repo = dir;
  mock.module("../config.js", () => ({ ...originalConfig, WORK_DIR: dir }));
}
mock.module("../runtime/branchWatcher.js", () => ({
  requestGitStateCheck: () => {},
}));
const { persistTurnWork } = await import("../runtime/turnPersist.js");

function originHas(ref: string): boolean {
  try {
    sh(join(root, "origin.git"), "rev-parse", "--verify", `refs/heads/${ref}`);
    return true;
  } catch {
    return false;
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "turn-persist-"));
  useRepo(join(root, "repo"));
  sh(root, "init", "-q", "--bare", "origin.git");
  sh(root, "init", "-q", "-b", CHAT, "repo");
  for (const [key, value] of [
    ["user.email", "eva@test"],
    ["user.name", "eva"],
    ["eva.chatBranch", CHAT],
  ]) {
    sh(repo, "config", key, value);
  }
  sh(repo, "remote", "add", "origin", join(root, "origin.git"));
  sh(repo, "commit", "-q", "--allow-empty", "-m", "start");
  sh(repo, "push", "-q", "origin", CHAT);
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("persistTurnWork with real git", () => {
  test("a detached HEAD goes back to the chat branch and saves the work", () => {
    sh(repo, "checkout", "-q", "--detach");
    writeFileSync(join(repo, "work.txt"), "unsaved");

    persistTurnWork();

    expect(sh(repo, "branch", "--show-current")).toBe(CHAT);
    expect(
      sh(join(root, "origin.git"), "show", `${CHAT}:work.txt`),
    ).toBe("unsaved");
  });

  test("a detached HEAD with commits on no branch stays put", () => {
    sh(repo, "checkout", "-q", "--detach");
    sh(repo, "commit", "-q", "--allow-empty", "-m", "stray");

    persistTurnWork();

    expect(sh(repo, "branch", "--show-current")).toBe("");
  });

  test("another chat's branch is never pushed", () => {
    sh(repo, "switch", "-q", "-c", "eva/session-other");
    writeFileSync(join(repo, "other.txt"), "theirs");

    persistTurnWork();

    expect(originHas("eva/session-other")).toBe(false);
  });

  test("a side branch of the chat is pushed", () => {
    sh(repo, "switch", "-q", "-c", `${CHAT}-fix`);
    writeFileSync(join(repo, "fix.txt"), "side");

    persistTurnWork();

    expect(originHas(`${CHAT}-fix`)).toBe(true);
  });
});
