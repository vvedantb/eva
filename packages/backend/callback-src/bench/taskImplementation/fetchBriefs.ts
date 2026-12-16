import { spawnSync } from "child_process";
import { join } from "path";
import { z } from "zod";
import { BRIEFS_FILE, REPO_ROOT, allCaseIds, loadCases, writeJson } from "./cases";

/**
 * Fetches every case's brief from prod (read-only internal query) into the
 * gitignored briefs file. Needs a prod deploy key, as `convex run --prod` does.
 */
const cases = loadCases();
const result = spawnSync(
  "npx",
  [
    "convex",
    "run",
    "--prod",
    "_agentTasks/evalInputs:getTaskEvalInputs",
    JSON.stringify({ ids: allCaseIds(cases) }),
  ],
  { cwd: join(REPO_ROOT, "packages/backend"), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (result.status !== 0) {
  process.stderr.write(result.stderr);
  process.exit(result.status ?? 1);
}
const rows = z.array(z.object({ id: z.string() }).passthrough()).parse(JSON.parse(result.stdout));
writeJson(BRIEFS_FILE, rows);
console.log(`Wrote ${rows.length} briefs to ${BRIEFS_FILE}`);
