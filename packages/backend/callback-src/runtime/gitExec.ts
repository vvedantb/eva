import { spawnSync } from "child_process";
import { READ_ONLY_CHECKOUT_GIT_CONFIG } from "@eva/shared/gitDefaults";
import { IN_OWN_FOLDER, WORK_DIR } from "../config.js";

const GIT_STEP_TIMEOUT_MS = 20_000;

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
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: "0",
      ...(IN_OWN_FOLDER ? { GIT_OPTIONAL_LOCKS: "0" } : {}),
    },
  });
  const stdout = (result.stdout || "").trim();
  const out = ((result.stdout || "") + (result.stderr || "")).trim();
  return { ok: result.status === 0, out, stdout };
}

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

export function isReadOnlyCheckout(): boolean {
  return readGitConfig(READ_ONLY_CHECKOUT_GIT_CONFIG) === "true";
}
