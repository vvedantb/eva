import { spawnSync } from "child_process";
import { READ_ONLY_CHECKOUT_GIT_CONFIG } from "@eva/shared/gitDefaults";
import { WORK_DIR } from "../config.js";

const GIT_STEP_TIMEOUT_MS = 20_000;

/**
 * Runs git against the sandbox checkout (or `cwd`). `out` is stdout+stderr
 * combined, for error matching and logs. `stdout` alone is for callers that
 * parse a value (HEAD sha, commit count, branch), so an exit-0 stderr warning
 * cannot corrupt it.
 *
 * Synchronous on purpose: callers run it on shutdown paths where the event loop
 * is already being torn down, so an async child would never settle.
 * `GIT_TERMINAL_PROMPT=0` keeps a credential prompt from hanging the timeout.
 */
export function git(
  args: string[],
  {
    cwd = WORK_DIR,
    timeoutMs = GIT_STEP_TIMEOUT_MS,
  }: { cwd?: string; timeoutMs?: number } = {},
): { ok: boolean; out: string; stdout: string } {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  const stdout = (result.stdout || "").trim();
  const out = ((result.stdout || "") + (result.stderr || "")).trim();
  return { ok: result.status === 0, out, stdout };
}

/** Abbreviated name of the checked-out branch ("HEAD" when detached), or "" when git fails. */
export function readCurrentBranch(
  options: { timeoutMs?: number } = {},
): string {
  const result = git(["rev-parse", "--abbrev-ref", "HEAD"], options);
  return result.ok ? result.stdout : "";
}

export function readGitConfig(key: string): string {
  const value = git(["config", "--get", key]);
  return value.ok ? value.stdout : "";
}

/** True in a read-only sandbox (a project coordinator's): turns there own no commits. */
export function isReadOnlyCheckout(): boolean {
  return readGitConfig(READ_ONLY_CHECKOUT_GIT_CONFIG) === "true";
}
