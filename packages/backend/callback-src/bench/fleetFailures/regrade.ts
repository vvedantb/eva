import { spawnSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { z } from "zod";
import { HILLCLIMB_DIR } from "../taskImplementation/cases";
import { CASES } from "./cases";
import { grade } from "./grade";
import { readLines, readRun } from "./readRun";

/** After a check or rubric changes: bun callback-src/bench/fleetFailures/regrade.ts <case,case> <variant> [variant ...] */
const [names, ...variants] = process.argv.slice(2);
const wanted = new Set(names.split(","));
const claudeBin = spawnSync("sh", ["-c", "command -v claude"], { encoding: "utf8" }).stdout.trim();
const rowSchema = z.looseObject({ case: z.string(), rep: z.number(), pass: z.boolean() });

await Promise.all(variants.map(async (variant) => {
  const root = join(HILLCLIMB_DIR, "fleet-failures", variant);
  const file = join(root, "results.jsonl");
  const rows = readLines(file).map((line) => rowSchema.parse(JSON.parse(line)));
  const next = await Promise.all(rows.map(async (row) => {
    const testCase = CASES.find((item) => item.id === row.case);
    if (!testCase || !wanted.has(row.case)) return row;
    const dir = join(root, "runs", `${row.case}-${row.rep}`);
    const graded = await grade(testCase, readRun(dir).run, "opus", claudeBin);
    if (graded === null) throw new Error(`${variant} ${row.case}#${row.rep}: the judge gave no verdict`);
    writeFileSync(join(dir, "grade.json"), JSON.stringify(graded.checks, null, 2));
    const pass = graded.checks.every((check) => check.pass);
    if (pass !== row.pass) console.log(`${variant} ${row.case}#${row.rep}: ${row.pass ? "pass" : "FAIL"} -> ${pass ? "pass" : "FAIL"}`);
    return { ...row, pass, checks: graded.checks };
  }));
  if (readFileSync(file, "utf8").split("\n").filter(Boolean).length !== rows.length) throw new Error(`${variant} is still running; regrade it when it ends`);
  writeFileSync(file, next.map((row) => JSON.stringify(row)).join("\n") + "\n");
}));
