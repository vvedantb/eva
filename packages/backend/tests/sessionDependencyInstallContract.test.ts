import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  attemptInstall,
  dependencyInstallCommand,
  openInstallError,
} from "../convex/_sandbox_runtime/git";
import { execHandle, WORKSPACE_DIR } from "../convex/_sandbox_runtime/helpers";
import { localGitSandboxHandle } from "./_helpers/localGitSandbox";

describe("dependency install commands", () => {
  test("yarn bootstraps the shim first", () => {
    const command = dependencyInstallCommand("yarn", "/w");
    expect(command.startsWith("{ command -v yarn >/dev/null || npm install -g yarn; } &&")).toBe(true);
    expect(command).toContain("yarn install");
  });

  test("pnpm may purge node_modules without a TTY prompt", () => {
    const command = dependencyInstallCommand("pnpm", "/w");
    expect(command.startsWith("{ command -v pnpm >/dev/null || npm install -g pnpm; } &&")).toBe(true);
    expect(command).toContain(
      "pnpm install --config.confirm-modules-purge=false",
    );
  });

  test("npm installs in place", () => {
    expect(dependencyInstallCommand("npm", "/w")).toBe("cd /w && npm install");
  });
});

describe("a failed package install", () => {
  function app() {
    const tmpDir = mkdtempSync(join(tmpdir(), "install-"));
    const dir = join(tmpDir, "repo");
    const stateFile = join(dir, "node_modules", ".yarn-integrity");
    mkdirSync(join(dir, "node_modules"), { recursive: true });
    const sandbox = localGitSandboxHandle({ workspace: dir, tmpDir });
    const attempt = (command: string) =>
      attemptInstall(sandbox, async () => {
        await execHandle(sandbox, command, 10);
      });
    return { sandbox, stateFile, attempt };
  }

  test("is not an error when a startup command installs the packages later", async () => {
    const { sandbox, stateFile, attempt } = app();
    writeFileSync(stateFile, "");
    utimesSync(stateFile, 1, 1);
    const error = await attempt("echo 'engine \"node\" is incompatible' && exit 1");
    expect(error).toContain('engine "node" is incompatible');
    expect(await openInstallError(sandbox, error, [WORKSPACE_DIR])).toBe(error);

    const later = Date.now() / 1000 + 60;
    writeFileSync(stateFile, "");
    utimesSync(stateFile, later, later);
    expect(await openInstallError(sandbox, error, [WORKSPACE_DIR])).toBeNull();
  });

  test("an install that worked leaves nothing open", async () => {
    const { sandbox, attempt } = app();
    const error = await attempt("true");
    expect(error).toBeNull();
    expect(await openInstallError(sandbox, error, [WORKSPACE_DIR])).toBeNull();
  });
});
