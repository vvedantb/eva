import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  EVA_ENV_FILE,
  EVA_ENV_SOURCE_CMD,
  ensureEvaEnvInteractiveHookScript,
  renderEvaEnvFile,
  tmuxNewSessionWithEvaEnv,
} from "../convex/_sandbox/evaEnvFile";

test("renderEvaEnvFile escapes single quotes for shell sourcing", () => {
  expect(
    renderEvaEnvFile({
      FOO: "bar",
      NOTE: "it's fine",
    }),
  ).toBe("export FOO='bar'\nexport NOTE='it'\\''s fine'\n");
});

test("renderEvaEnvFile ends with a trailing newline", () => {
  expect(renderEvaEnvFile({ A: "1" }).endsWith("\n")).toBe(true);
});

test("tmuxNewSessionWithEvaEnv starts interactive bash with sandbox env sourced", () => {
  const cmd = tmuxNewSessionWithEvaEnv("eva_terminal", "/tmp/repo");
  expect(cmd).toContain("tmux new-session -d -s eva_terminal -c /tmp/repo");
  expect(cmd).toContain(EVA_ENV_SOURCE_CMD);
  expect(cmd).toContain("exec bash -i");
  expect(cmd).toContain(EVA_ENV_FILE);
});

test("ensureEvaEnvInteractiveHookScript installs profile.d and bashrc hooks", () => {
  const script = ensureEvaEnvInteractiveHookScript();
  expect(script).toContain("/etc/profile.d/eva-sandbox-env.sh");
  expect(script).toContain(EVA_ENV_SOURCE_CMD);
  expect(script).toContain("# eva-sandbox-env");
  expect(script).toContain("/home/eva/.bashrc");
  expect(script).not.toMatch(/do\s*;/);
  const withSourcePrefix = `${EVA_ENV_SOURCE_CMD}; ${script}`;
  expect(withSourcePrefix).not.toMatch(/do\s*;/);
});

test("a new shell's prompt says eva in place of the Linux user and host, also after a second start", () => {
  const home = mkdtempSync(join(tmpdir(), "eva-prompt-"));
  try {
    const rc = join(home, ".bashrc");
    writeFileSync(rc, "PS1='[\\u@\\h \\w]\\$ '\n");
    writeFileSync(join(home, "sudo"), "#!/bin/sh\ncat >/dev/null </dev/null\n", { mode: 0o755 });
    const run = (...args: string[]) =>
      execFileSync("bash", args, {
        env: { HOME: home, PATH: `${home}:${process.env.PATH}` },
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    run("-c", ensureEvaEnvInteractiveHookScript());
    const once = readFileSync(rc, "utf8");
    run("-c", ensureEvaEnvInteractiveHookScript());
    expect(readFileSync(rc, "utf8")).toBe(once);
    expect(run("--rcfile", rc, "-ic", 'printf %s "$PS1"')).toBe("[eva \\w]\\$ ");
    expect(run("-c", `set -euo pipefail; unset PS1; . ${rc}; echo ok`)).toBe("ok\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
