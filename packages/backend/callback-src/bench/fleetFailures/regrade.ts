import { spawnSync } from "child_process";
import { readFileSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { parseArgs } from "util";
import { z } from "zod";
import { HILLCLIMB_DIR } from "../taskImplementation/cases";
import type { FleetCase } from "./case";
import { CASES as SHIPPED_CASES } from "./cases";
import { grade } from "./grade";
import { readLines, readRun } from "./readRun";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { "cases-file": { type: "string" } } });
const [names, ...variants] = positionals;
const casesFile = values["cases-file"];
const CASES: readonly FleetCase[] = casesFile ? (await import(resolve(casesFile))).CASES : SHIPPED_CASES;
const wanted = new Set(names.split(","));
const unknown = [...wanted].filter((name) => !CASES.some((item) => item.id === name));
if (unknown.length > 0) throw new Error(`no such case: ${unknown.join(", ")}`);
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
