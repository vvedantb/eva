import {
  addedLines,
  changedLines,
  MIGRATION,
  SCHEMA,
  type ChangedFile,
} from "../_github/mergeRisk";

const MIGRATION_FILE = /(^|\/)[^/]*migrations?[^/]*(\/|\.\w+$)/i;
const SCHEMA_FILE = /(^|\/)(_?validators|schemas?)(\/|\.\w+$)/i;
const CI_CONFIG =
  /(^|\/)(\.github|\.circleci|\.buildkite|\.husky)\/|(^|\/)(\.gitlab-ci|azure-pipelines|bitbucket-pipelines)\.ya?ml$|(^|\/)Jenkinsfile$/;
const CHECK_SCRIPTS = /(^|\/)(scripts|benchmarks?|bench|loadtests?|perf)\//i;
const LIMIT_FILE = /(baseline|budget|threshold)[^/]*$/i;
const CHECK_CONFIG =
  /(^|\/)(\.?(oxlint|eslint|stylelint|biome|knip|jest|vitest|playwright|codecov)[^/]*|tsconfig[^/]*\.json|pytest\.ini|\.?ruff\.toml|mypy\.ini)$/i;
const TEST_FILE = /\.(test|spec)\.\w+$|(^|\/)(tests?|__tests__)\//i;
const LIMIT_LINE = /budget|(?<![\w-])baselines?\b/i;
const SILENCED_CHECK =
  /\b(it|test|describe)\.(skip|todo|only)\b|\b(xit|xdescribe)\(|(eslint|oxlint|biome)-(disable|ignore)|@ts-(ignore|expect-error|nocheck)|pytest\.mark\.skip|#\s*noqa|#\s*type:\s*ignore/;

type Rule = { reason: string; matches: (file: ChangedFile) => boolean };

const byPath =
  (...patterns: RegExp[]) =>
  (file: ChangedFile): boolean =>
    [file.filename, file.previous_filename].some(
      (path) =>
        path !== undefined && patterns.some((pattern) => pattern.test(path)),
    );

const RULES: ReadonlyArray<Rule> = [
  {
    reason: "It changes a migration",
    matches: byPath(MIGRATION, MIGRATION_FILE),
  },
  { reason: "It changes the schema", matches: byPath(SCHEMA, SCHEMA_FILE) },
  { reason: "It changes a CI workflow", matches: byPath(CI_CONFIG) },
  {
    reason: "It changes a check, its config or its limits",
    matches: (file) =>
      byPath(CHECK_SCRIPTS, LIMIT_FILE, CHECK_CONFIG)(file) ||
      changedLines(file.patch ?? "").some((line) => LIMIT_LINE.test(line)),
  },
  {
    reason: "It removes a test or silences a check",
    matches: (file) =>
      (file.status === "removed" && TEST_FILE.test(file.filename)) ||
      addedLines(file.patch).some((line) => SILENCED_CHECK.test(line)),
  },
  {
    reason: "GitHub does not show the full change",
    matches: (file) =>
      file.patch === undefined &&
      (file.status !== "renamed" || file.additions + file.deletions > 0),
  },
];

/** Why a person must merge this change, or null when Eva may merge it alone. */
export function autoMergeBlocker(
  files: ReadonlyArray<ChangedFile>,
): string | null {
  for (const { reason, matches } of RULES) {
    const file = files.find(matches);
    if (file !== undefined) return `${reason}: ${file.filename}`;
  }
  return null;
}
