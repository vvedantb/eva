import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build, type BuildFailure } from "esbuild";

const convexDir = join(import.meta.dir, "../convex");

function runsInConvexRuntime(path: string): boolean {
  if (path.startsWith("_generated/")) return false;
  if (path.split("/").at(-1)?.split(".").length !== 2) return false;
  return !/^\s*["']use node["']/m.test(
    readFileSync(join(convexDir, path), "utf8"),
  );
}

test("files without \"use node\" bundle for the Convex runtime, as a deploy needs", async () => {
  const files = [...new Bun.Glob("**/*.{ts,tsx,js}").scanSync(convexDir)];
  const failures = await build({
    entryPoints: files.filter(runsInConvexRuntime),
    absWorkingDir: convexDir,
    outdir: "out",
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
    target: "esnext",
    conditions: ["convex", "module"],
    splitting: true,
    jsx: "automatic",
    logLevel: "silent",
  }).then(
    () => [],
    (failure: BuildFailure) =>
      failure.errors.map((e) => `${e.location?.file}: ${e.text}`),
  );
  expect(failures).toEqual([]);
}, 60_000);
