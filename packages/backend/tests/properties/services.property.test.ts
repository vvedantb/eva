import { expect, test } from "bun:test";
import fc from "fast-check";
import path from "node:path";
import { isValidSandboxViewerPath } from "../../convex/_sandbox_runtime/services";
import { LEGACY_WORKSPACE_DIR, WORKSPACE_DIR } from "../../convex/_sandbox_runtime/helpers";
import { WORKSPACE_ROOT } from "../../convex/_sandbox_runtime/workspaceLayout";

const ROOTS = [WORKSPACE_DIR, LEGACY_WORKSPACE_DIR, WORKSPACE_ROOT];
const DENIED = [".git", ".eva-env.sh", "git-credentials.env"];

const segmentArb = fc.constantFrom(
  "tmp",
  "repo",
  "workspace",
  "vercel",
  "sandbox",
  "home",
  "etc",
  "passwd",
  "src",
  "a.ts",
  ".git",
  ".gitignore",
  ".eva-env.sh",
  "git-credentials.env",
  "config",
  "..",
  ".",
  "",
  "..hidden",
);

const pathArb = fc.oneof(
  fc.array(segmentArb, { maxLength: 7 }).map((segments) => `/${segments.join("/")}`),
  fc
    .tuple(fc.constantFrom(...ROOTS, "/tmp", "/", "/workspace"), fc.array(segmentArb, { maxLength: 6 }))
    .map(([root, segments]) => `${root}/${segments.join("/")}`),
  fc.string(),
);

test("dcd8aa3a3: a path the File Viewer accepts never resolves outside a workspace root and never reaches a credential file", () => {
  fc.assert(
    fc.property(pathArb, (candidate) => {
      if (!isValidSandboxViewerPath(candidate)) return;
      const resolved = path.posix.resolve(candidate);
      expect(ROOTS.some((root) => resolved === root || resolved.startsWith(`${root}/`))).toBe(true);
      expect(resolved.split("/").some((segment) => DENIED.includes(segment))).toBe(false);
    }),
    { numRuns: 2000 },
  );
});
