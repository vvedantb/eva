import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { z } from "zod";
import { HILLCLIMB_DIR } from "../taskImplementation/cases";

/** bun callback-src/bench/fleetFailures/report.ts baseline v1 v2 */
const rowSchema = z.object({
  case: z.string(), rep: z.number(), kind: z.enum(["failure", "guard"]), split: z.enum(["train", "heldOut"]),
  pass: z.boolean(), cost_usd: z.number(), judge_cost_usd: z.number(), latency_s: z.number(),
  checks: z.array(z.object({ id: z.string(), pass: z.boolean() })),
});
type Row = z.infer<typeof rowSchema>;

const Z = 1.96;
/** Wilson 95% interval: honest at small counts and near 0% or 100%. */
function interval(passed: number, total: number): string {
  if (total === 0) return "no runs";
  const p = passed / total;
  const scale = 1 + Z ** 2 / total;
  const middle = (p + Z ** 2 / (2 * total)) / scale;
  const half = (Z * Math.sqrt((p * (1 - p)) / total + Z ** 2 / (4 * total ** 2))) / scale;
  const percent = (value: number) => Math.round(value * 100);
  return `${percent(p)}% (${passed}/${total}, 95% ${percent(middle - half)}-${percent(middle + half)})`;
}
const score = (rows: Row[]) => interval(rows.filter((row) => row.pass).length, rows.length);

const variants = process.argv.slice(2).map((name) => {
  const dir = join(HILLCLIMB_DIR, "fleet-failures", name);
  const lines = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8").split("\n").filter(Boolean) : []);
  return { name, rows: lines("results.jsonl").map((line) => rowSchema.parse(JSON.parse(line))), errors: lines("errors.jsonl").length };
});

for (const { name, rows, errors } of variants) {
  const failures = rows.filter((row) => row.kind === "failure");
  const cost = rows.reduce((sum, row) => sum + row.cost_usd + row.judge_cost_usd, 0);
  console.log(`${name}
  failure cases, tuned on  ${score(failures.filter((row) => row.split === "train"))}
  failure cases, held out  ${score(failures.filter((row) => row.split === "heldOut"))}
  guards                   ${score(rows.filter((row) => row.kind === "guard"))}
  list price $${cost.toFixed(2)}, mean run ${Math.round(rows.reduce((sum, row) => sum + row.latency_s, 0) / Math.max(1, rows.length))}s, ${errors} error rows`);
}

const cases = [...new Map(variants.flatMap(({ rows }) => rows.map((row) => [row.case, row]))).values()]
  .sort((a, b) => a.kind.localeCompare(b.kind) || b.split.localeCompare(a.split) || a.case.localeCompare(b.case));
console.log(`\n${"case".padEnd(28)}${variants.map(({ name }) => name.padEnd(12)).join("")}failed checks in ${variants.at(-1)?.name}`);
for (const item of cases) {
  const cells = variants.map(({ rows }) => {
    const mine = rows.filter((row) => row.case === item.case);
    return `${mine.filter((row) => row.pass).length}/${mine.length}`.padEnd(12);
  });
  const failed = new Map<string, number>();
  for (const row of variants.at(-1)?.rows ?? []) {
    if (row.case !== item.case) continue;
    for (const check of row.checks) if (!check.pass) failed.set(check.id, (failed.get(check.id) ?? 0) + 1);
  }
  const mark = item.kind === "guard" ? "G " : item.split === "heldOut" ? "H " : "  ";
  console.log(`${(mark + item.case).padEnd(28)}${cells.join("")}${[...failed].map(([id, count]) => `${id}×${count}`).join(", ")}`);
}
