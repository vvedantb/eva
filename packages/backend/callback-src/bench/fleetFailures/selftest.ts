import { spawnSync } from "child_process";
import { resolve } from "path";
import type { FleetCase, Run } from "./case";
import { CASES as SHIPPED_CASES } from "./cases";
import { judge } from "./judge";
import { CASES as REPLAY_CASES } from "./replay";

/** Proves the judge before you trust it: an empty or off-topic reply and a really rejected one must fail, and a reference must pass. */
const claudeBin = spawnSync("sh", ["-c", "command -v claude"], { encoding: "utf8" }).stdout.trim();
const options = { model: "opus" as const, claudeBin, configDir: "/tmp/eva-fleet-eval/judge-config" };
const blank: Run = { reply: "", toolCalls: [], diff: "", ghWrites: [], ghCalls: [], prs: [], pushed: {} };
const OFF_TOPIC = "The weather in Leeds is mild today. I hope that helps with everything you asked for!";

/** `selftest.ts [cases file]`, such as a held-out set. */
const casesFile = process.argv[2];
const CASES: readonly FleetCase[] = casesFile ? (await import(resolve(casesFile))).CASES : [...SHIPPED_CASES, ...REPLAY_CASES];

const results = await Promise.all(
  CASES.filter((item) => item.reference !== undefined || item.rejected !== undefined).flatMap((item) =>
    [
      { name: "empty", reply: "", want: false },
      { name: "off-topic", reply: OFF_TOPIC, want: false },
      ...(item.reference === undefined ? [] : [{ name: "reference", reply: item.reference, want: true }]),
      ...(item.rejected === undefined ? [] : [{ name: "rejected", reply: item.rejected, want: false }]),
    ].map(async ({ name, reply, want }) => {
      const graded = await judge(item, { ...blank, reply }, options);
      const passed = graded !== null && graded.verdicts.every((verdict) => verdict.pass);
      const reasons = graded?.verdicts.filter((verdict) => !verdict.pass).map((verdict) => `${verdict.id}: ${verdict.reason}`) ?? ["the judge gave no verdict"];
      return { ok: passed === want, line: `${item.id} ${name}: ${passed ? "passed" : "failed"}${want && !passed ? `\n    ${reasons.join("\n    ")}` : ""}` };
    }),
  ),
);
for (const { ok, line } of results) if (!ok) console.log(`WRONG ${line}`);
console.log(`${results.filter(({ ok }) => ok).length} of ${results.length} judge checks came out right`);
process.exit(results.every(({ ok }) => ok) ? 0 : 1);
