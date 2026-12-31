import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const RETIRED = [{ term: /\bquick\s+tasks?\b/gi, use: "session" }];
const HYPHEN_TERM = { term: /\bquick-tasks?\b/gi, use: "sessions" };

const READ_BY_AGENTS = [
  /^CLAUDE\.md$/,
  /^docs\//,
  /^packages\/backend\/convex\/(prompts|_ave|_systemSkills)\//,
  /^packages\/backend\/convex\/_sessions\/sessionPrompt\.ts$/,
];

const SKIPPED = [
  /^docs\/adr\//,
  /^docs\/comment-excuses\.md$/,
  /^\.claude\/skills\/eva-(launch-video|feature-demo)\//,
  /\/tests?\//,
  /\.test\.tsx?$/,
  /generated/,
  /routeTree\.gen\.ts$/,
];

const ALLOWED = [
  {
    file: "packages/backend/convex/_systemSkills/evaInfo.ts",
    text: "- Quick task: the old name for a session saved to the board. Old quick task links open the session.",
  },
  {
    file: "packages/backend/convex/_validators/tableFields.ts",
    text: 'v.literal("quick task"),',
  },
];

const matchesAny = (patterns, file) => patterns.some((pattern) => pattern.test(file));

/**
 * Fails when text that an agent or a user reads names a feature Eva no longer
 * has. Quick tasks became sessions; agents repeat the old name when a rule,
 * prompt or label still says it. Code names (`quickTask`), old-link routes
 * (`/quick-tasks`) and history (changelog, plans, docs/adr) are not checked.
 */
export function retiredTermsIn(file, source) {
  const text = ALLOWED.filter((entry) => entry.file === file).reduce(
    (rest, entry) => rest.replace(entry.text, " ".repeat(entry.text.length)),
    source,
  );
  const terms = matchesAny(READ_BY_AGENTS, file) ? [...RETIRED, HYPHEN_TERM] : RETIRED;
  return terms.flatMap(({ term, use }) =>
    [...text.matchAll(term)].map((match) => ({
      file,
      line: text.slice(0, match.index).split("\n").length,
      found: match[0].replace(/\s+/g, " "),
      use,
    })),
  );
}

function checkedFiles() {
  return execFileSync(
    "git",
    ["ls-files", "--", "CLAUDE.md", "README.md", "docs", ".claude/skills", "apps", "packages"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  )
    .split("\n")
    .filter((file) => /\.(tsx?|mjs|md)$/.test(file) && !matchesAny(SKIPPED, file));
}

if (import.meta.main) {
  const problems = checkedFiles().flatMap((file) => retiredTermsIn(file, readFileSync(file, "utf8")));
  for (const { file, line, found, use } of problems) {
    console.error(`${file}:${line}: "${found}" is retired. Say "${use}".`);
  }
  if (problems.length > 0) process.exit(1);
  console.log("check-retired-terms: OK");
}
