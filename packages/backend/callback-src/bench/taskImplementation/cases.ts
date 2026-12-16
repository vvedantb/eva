import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { z } from "zod";

export const REPO_ROOT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../..",
);
export const CASES_FILE = join(
  REPO_ROOT,
  "benchmarks/task-implementation/cases.json",
);
/** Brief text fetched from prod at run time. Gitignored: it holds task text. */
export const BRIEFS_FILE = join(REPO_ROOT, ".claude/hillclimb/briefs.local.json");
export const HILLCLIMB_DIR = join(REPO_ROOT, ".claude/hillclimb");

const stratumSchema = z.enum(["word", "substrOnly", "none"]);
export type Stratum = z.infer<typeof stratumSchema>;

const casesSchema = z.object({
  strataSizes: z.record(stratumSchema, z.number().int().positive()),
  uiDetector: z.array(
    z.object({
      id: z.string(),
      stratum: stratumSchema,
      ui: z.boolean(),
      unclear: z.boolean().optional(),
    }),
  ),
  implementation: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["ui", "backend", "mixed"]),
      mergedCommit: z.string().regex(/^[0-9a-f]{40}$/),
      pr: z.number().int(),
    }),
  ),
});
export type Cases = z.infer<typeof casesSchema>;

/** One row of `_agentTasks/evalInputs:getTaskEvalInputs`. */
const briefSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  taskNumber: z.number().optional(),
  isQuickTask: z.boolean(),
  repoOwner: z.string(),
  repoName: z.string(),
  rootDirectory: z.string(),
  systemPrompt: z.string().optional(),
  agentMemoryEnabled: z.boolean(),
});
export type Brief = z.infer<typeof briefSchema>;

export function loadCases(): Cases {
  return casesSchema.parse(JSON.parse(readFileSync(CASES_FILE, "utf8")));
}

export function allCaseIds(cases: Cases): string[] {
  return [
    ...cases.uiDetector.map((row) => row.id),
    ...cases.implementation.map((row) => row.id),
  ];
}

/** Briefs by task id; fails loudly when a case has no brief. */
export function loadBriefs(ids: readonly string[]): Map<string, Brief> {
  const rows = z
    .array(briefSchema)
    .parse(JSON.parse(readFileSync(BRIEFS_FILE, "utf8")));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new Error(
      `${missing.length} case(s) have no brief in ${BRIEFS_FILE}; run fetchBriefs.ts. First: ${missing[0]}`,
    );
  }
  return byId;
}

export function writeJson(path: string, value: object): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}
