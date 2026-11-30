import { execFileSync, execSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  GH_SHIM_SCRIPT,
  HELPER_CONFIG_PATH,
  HELPER_SCRIPT,
} from "../convex/_sandbox_runtime/gitCredentials";

function hasShellTools(): boolean {
  try {
    execSync("command -v bash && command -v jq && command -v cksum && command -v git", {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

const bashDescribe = hasShellTools() ? describe : describe.skip;

const nowSeconds = () => Math.floor(Date.now() / 1000);

// The sandbox exports the installation token minted at start-up; after an hour
// GitHub rejects it. The fake `gh` stands in for `gh auth status`: it fails
// unless it runs with the token the backend currently hands out.
bashDescribe("gh shim gives gh a fresh token, not the start-up one", () => {
  let dir: string;
  let shimDir: string;
  let callsFile: string;
  let pathEnv: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "gh-shim-"));
    shimDir = join(dir, "shim");
    const realDir = join(dir, "real");
    const stubDir = join(dir, "stub");
    mkdirSync(shimDir);
    mkdirSync(realDir);
    mkdirSync(stubDir);
    callsFile = join(dir, "curl-calls");

    const configPath = join(dir, "git-credentials.env");
    writeFileSync(
      configPath,
      "EVA_SANDBOX_SECRET=secret\nCONVEX_SITE_URL=https://example.invalid\n",
    );
    writeFileSync(
      join(stubDir, "curl"),
      `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "${callsFile}"\nprintf '{"token":"ghs_fresh","expiresAt":${nowSeconds() + 3600}}'\n`,
    );
    const helper = join(dir, "git-credential-eva");
    writeFileSync(
      helper,
      HELPER_SCRIPT.replace(HELPER_CONFIG_PATH, configPath).replaceAll(
        "/tmp/git-cred-cache-",
        join(dir, "cache-"),
      ),
    );
    writeFileSync(
      join(realDir, "gh"),
      `#!/usr/bin/env bash\nif [ "$GH_TOKEN" = ghs_fresh ] && [ "$GITHUB_TOKEN" = ghs_fresh ]; then echo "Logged in"; else echo "The token in GH_TOKEN is invalid." >&2; exit 1; fi\n`,
    );
    writeFileSync(
      join(shimDir, "gh"),
      GH_SHIM_SCRIPT.replace("/home/eva/.local/bin/git-credential-eva", helper),
    );
    for (const file of [
      join(stubDir, "curl"),
      helper,
      join(realDir, "gh"),
      join(shimDir, "gh"),
    ]) {
      chmodSync(file, 0o755);
    }

    execSync(
      "git init -q repo && git -C repo remote add origin https://github.com/owner/linked.git",
      { cwd: dir },
    );

    pathEnv = [shimDir, stubDir, realDir, process.env.PATH ?? ""].join(":");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const runGh = (args: string[], cwd: string) =>
    execFileSync(join(shimDir, "gh"), args, {
      cwd,
      env: {
        ...process.env,
        PATH: pathEnv,
        GH_TOKEN: "ghs_startup_expired",
        GITHUB_TOKEN: "ghs_startup_expired",
      },
      encoding: "utf8",
    });

  const requestedPaths = () =>
    execSync(`grep -o '"path":"[^"]*"' "${callsFile}" || true`, {
      encoding: "utf8",
    }).trim();

  test("gh auth status passes when the start-up token has expired", () => {
    expect(runGh(["auth", "status"], join(dir, "repo"))).toContain("Logged in");
  });

  test("the token is asked for the checkout's origin repo", () => {
    runGh(["auth", "status"], join(dir, "repo"));
    expect(requestedPaths()).toBe('"path":"owner/linked.git"');
  });

  test("--repo picks the repo the token is asked for", () => {
    runGh(["pr", "list", "--repo", "owner/other"], join(dir, "repo"));
    expect(requestedPaths()).toBe('"path":"owner/other"');
  });
});
