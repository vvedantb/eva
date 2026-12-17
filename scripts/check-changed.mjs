import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "origin/main";
const LINTABLE = /\.(?:tsx?|jsx?|mjs|cjs)$/;

function run(cmd, args, { inherit = false } = {}) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function lines(text) {
  return text.split("\n").filter(Boolean);
}

function changedFiles() {
  if (run("git", ["rev-parse", "--verify", "-q", BASE]).status !== 0) {
    run("git", ["fetch", "-q", "origin", "main"]);
  }
  const mergeBase = run("git", ["merge-base", BASE, "HEAD"]);
  if (mergeBase.status !== 0) {
    console.error(`check:changed: cannot find merge base with ${BASE}.`);
    process.exit(1);
  }
  const tracked = run("git", [
    "diff",
    "--name-only",
    "--diff-filter=ACMR",
    mergeBase.stdout.trim(),
  ]);
  const untracked = run("git", ["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...lines(tracked.stdout), ...lines(untracked.stdout)])];
}

const files = changedFiles().filter((f) => LINTABLE.test(f));
let failed = false;

if (files.length > 0) {
  const snapshot = () => files.map((f) => readFileSync(path.join(ROOT, f), "utf8")).join("\0");
  const before = snapshot();
  const fix = run("pnpm", [
    "exec",
    "oxlint",
    "-c",
    "scripts/oxlint/no-comments.json",
    "--fix",
    "--no-error-on-unmatched-pattern",
    ...files,
  ]);
  if (before !== snapshot()) {
    console.log("check:changed: no-comments removed comments. Review and stage the edits.");
  }
  if (fix.status !== 0) {
    failed = true;
    console.error(fix.stdout + fix.stderr);
    console.error("check:changed: no-comments errors remain. Fix them by hand.");
  }
}

const design = run("node", ["scripts/design-check.mjs"]);
if (design.status !== 0) {
  failed = true;
  console.error(design.stdout + design.stderr);
}

if (failed) process.exit(1);
console.log(`check:changed: OK (${files.length} changed file${files.length === 1 ? "" : "s"} checked).`);
