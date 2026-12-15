import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = path.join(ROOT, ".oxlintrc.json");
const RULE = "vvedantb/no-comments";

/**
 * An exemption is stale when its file is gone, or when the file no longer has
 * a comment the rule would reject. Either way the override in `.oxlintrc.json`
 * should drop that path, or a new comment there never fails CI.
 *
 * @param {string[]} listed
 * @param {{ exists: (file: string) => boolean, violations: Set<string> }} input
 */
export function classifyExemptions(listed, { exists, violations }) {
  const missing = [];
  const clean = [];
  for (const file of listed) {
    if (!exists(file)) missing.push(file);
    else if (!violations.has(file)) clean.push(file);
  }
  return { missing, clean };
}

export function exemptionFiles(config) {
  const files = [];
  for (const override of config.overrides ?? []) {
    if (override.rules?.[RULE] !== "off") continue;
    for (const file of override.files ?? []) files.push(file);
  }
  return files;
}

function repoRelative(filename) {
  const absolute = path.isAbsolute(filename)
    ? filename
    : path.resolve(ROOT, filename);
  return path.relative(ROOT, absolute).split(path.sep).join("/");
}

function violationFiles(listed) {
  const oxlint = path.join(ROOT, "node_modules", ".bin", "oxlint");
  const result = spawnSync(
    oxlint,
    [
      "-c",
      "scripts/oxlint/no-comments.json",
      "--format=json",
      "--no-error-on-unmatched-pattern",
      ...listed,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  if (result.error) throw result.error;
  if (!result.stdout) {
    throw new Error(result.stderr || "oxlint returned no output");
  }
  const data = JSON.parse(result.stdout);
  const found = new Set();
  for (const diagnostic of data.diagnostics ?? []) {
    if (diagnostic.code !== "vvedantb(no-comments)") continue;
    found.add(repoRelative(diagnostic.filename));
  }
  return found;
}

function main() {
  const listed = exemptionFiles(JSON.parse(readFileSync(CONFIG, "utf8")));
  const present = listed.filter((file) => existsSync(path.join(ROOT, file)));
  const { missing, clean } = classifyExemptions(listed, {
    exists: (file) => present.includes(file),
    violations: present.length === 0 ? new Set() : violationFiles(present),
  });

  if (missing.length === 0 && clean.length === 0) {
    console.log(
      `check-no-comments-exemptions: OK — ${listed.length} exemption${listed.length === 1 ? "" : "s"}, each still names a banned comment.`,
    );
    return 0;
  }

  for (const file of missing) {
    console.error(
      `check-no-comments-exemptions: ${file} is listed under the ${RULE} off override, but that file does not exist. Remove it from .oxlintrc.json.`,
    );
  }
  for (const file of clean) {
    console.error(
      `check-no-comments-exemptions: ${file} is exempt from ${RULE}, but it has no banned comment. Remove it from the override in .oxlintrc.json.`,
    );
  }
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
