import { appendFileSync, readFileSync } from "node:fs";
import { isRegression, needsBase } from "./report.mjs";

const [head, base] = process.argv.slice(2).map(file => JSON.parse(readFileSync(file, "utf8")).metrics);
if (!base) {
  const needed = needsBase(head);
  console.log(needed ? "Some results can regress against the base." : "Every result is too small to regress against any base.");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "needed=" + needed + "\n");
} else {
  const rows = Object.entries(head).filter(([name]) => base[name]).map(([name, metric]) => {
    const previous = base[name].median;
    const failed = isRegression(name, metric, previous);
    if (failed) process.exitCode = 1;
    return "| " + [name, previous.toFixed(2), metric.median.toFixed(2), (metric.median - previous).toFixed(2), failed ? "FAIL" : "pass"].join(" | ") + " |";
  });
  if (!rows.length) throw new Error("The base has no result to compare");
  const markdown = ["### Change against the base commit", "", "Medians, measured on the same runner.", "",
    "| Metric | Base | This commit | Change | Result |", "|---|---:|---:|---:|---|", ...rows].join("\n") + "\n";
  console.log(markdown);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
}
