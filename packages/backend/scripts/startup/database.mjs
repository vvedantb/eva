import { parseArgs } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { profile, violations } from "./profile.mjs";
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const { values } = parseArgs({ options: {
  baseline: { type: "string" }, output: { type: "string" }, strict: { type: "boolean" },
  deployment: { type: "string" },
} });
const price = Number(process.env.EVA_DB_USD_PER_GB);
const limit = Number(process.env.EVA_LOG_LIMIT ?? 1000);
if (!Number.isInteger(limit) || limit < 1 || limit > 10000) throw new Error("Expected 1 to 10000 logs");
const backend = fileURLToPath(new URL("../../", import.meta.url));
const cli = spawn(process.execPath, ["node_modules/convex/bin/main.js", "logs", "--prod", "--success", "--jsonl", "--history", String(limit)], {
  cwd: backend, stdio: ["ignore", "pipe", "pipe"],
});
const entries = [];
const timeout = setTimeout(() => cli.kill("SIGKILL"), values.deployment ? 5000 : 15000);
let idle;
let events = 0;
const lines = createInterface({ input: cli.stdout });
cli.stderr.resume();
try {
  for await (const line of lines) {
    if (!line.startsWith("{")) continue;
    const { kind, identifier, usageStats, executionTime, executionTimestamp, requestId, parentExecutionId, cachedResult, error, udfType } = JSON.parse(line);
    clearTimeout(idle);
    idle = setTimeout(() => cli.kill("SIGKILL"), 1000);
    events++;
    if (kind === "Completion") entries.push({ kind, identifier, usageStats, executionTime, executionTimestamp, requestId, parentExecutionId, cachedResult, error: Boolean(error), udfType });
    if (events >= limit) break;
  }
} finally {
  clearTimeout(timeout);
  clearTimeout(idle);
  cli.kill("SIGKILL");
}
const cutoff = Number(values.deployment ?? 0);
const report = profile(entries.filter(row => row.executionTimestamp >= cutoff), { price });
if (!report.functions.length) throw new Error("No completion statistics in the selected window");
let activeUsers = Number(process.env.EVA_ACTIVE_USERS);
if (!Number.isFinite(activeUsers)) {
  try {
    const start = Math.floor(report.first * 1000);
    const query = "const users=await ctx.db.query('userPresence').take(5001); return users.length>5000?null:users.filter(u=>u.lastSeenAt>=" + start + ").length";
    const result = execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "run", "--prod", "--inline-query", query],
      { cwd: backend, encoding: "utf8", timeout: 5000, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"] });
    activeUsers = Number(result.trim());
  } catch {
    activeUsers = NaN;
  }
}
const current = profile(entries.filter(row => row.executionTimestamp >= cutoff), {
  price, activeUsers: Number.isSafeInteger(activeUsers) && activeUsers >= 0 ? activeUsers : undefined,
});
const base = values.baseline ? JSON.parse(readFileSync(values.baseline, "utf8"))
  : profile(entries.filter(row => row.executionTimestamp < cutoff));
const alerts = violations(current, base);
const summary = { events, ...current, alerts };
if (values.output) writeFileSync(values.output, JSON.stringify(summary, null, 2));
if (values.deployment) {
  console.log("Database totals", current.documents, "documents", current.bytes, "bytes", current.activeUsers ?? "unknown", "active users");
  const ranked = current.functions.filter(row => row.type === "Query");
  for (const row of ranked.toSorted((a, b) => b.ms.p95 - a.ms.p95).slice(0, 10))
    console.log("Query p95", row.name, row.ms.p95, "ms, max", row.maxMs, "ms", row.reads.p95, "documents", row.calls, "calls");
  for (const row of ranked.slice(0, 10)) console.log("Query I/O", row.name, row.readBytes, "bytes");
  for (const alert of alerts) console.warn("Performance warning", alert);
} else console.log(JSON.stringify(summary, null, 2));
if (values.strict && alerts.length) process.exitCode = 1;
