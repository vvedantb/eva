import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildTypecheckCommand,
  shellSingleQuote,
} from "../convex/_sandbox_runtime/typecheckCommand";

describe("shellSingleQuote", () => {
  test("wraps a plain path", () => {
    expect(shellSingleQuote("/tmp/repo")).toBe("'/tmp/repo'");
  });

  test("escapes embedded single quotes", () => {
    expect(shellSingleQuote("a'b")).toBe("'a'\\''b'");
  });
});

describe("buildTypecheckCommand", () => {
  test("cds to the workspace root when no app directory is set", () => {
    expect(buildTypecheckCommand("")).toContain("cd '/tmp/repo' &&");
    expect(buildTypecheckCommand("")).toContain("npx tsc --noEmit");
  });

  test("scopes to the app root directory", () => {
    expect(buildTypecheckCommand("apps/web")).toContain(
      "cd '/tmp/repo/apps/web' &&",
    );
  });

  test("skips the check and exits 0 when the directory has no tsconfig.json", () => {
    const directory = mkdtempSync(join(tmpdir(), "eva-typecheck-"));
    const command = buildTypecheckCommand("").replace(
      "cd '/tmp/repo'",
      `cd ${shellSingleQuote(directory)}`,
    );
    const result = Bun.spawnSync(["bash", "-c", command]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain("typecheck skipped");
  });
});
