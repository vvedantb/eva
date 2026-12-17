import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const price = Number(process.env.EVA_DB_USD_PER_GB);
const limit = Number(process.env.EVA_LOG_LIMIT ?? 1000);
if (!Number.isInteger(limit) || limit < 1 || limit > 10000) throw new Error("Expected 1 to 10000 logs");
const backend = fileURLToPath(new URL("../../", import.meta.url));
const cli = spawn(process.execPath, ["node_modules/convex/bin/main.js", "logs", "--prod", "--success", "--jsonl", "--history", String(limit)], {
  cwd: backend, stdio: ["ignore", "pipe", "pipe"],
});
const totals = new Map();
const timeout = setTimeout(() => cli.kill(), 15000);
let idle;
let events = 0;
const lines = createInterface({ input: cli.stdout });
cli.stderr.resume();
try {
  for await (const line of lines) {
    if (!line.startsWith("{")) continue;
    const { kind, identifier, usageStats } = JSON.parse(line);
    clearTimeout(idle);
    idle = setTimeout(() => cli.kill(), 1500);
    events++;
    if (kind === "Completion" && usageStats) {
      const { databaseReadDocuments, databaseReadBytes, databaseWriteBytes } = usageStats;
      if (![databaseReadDocuments, databaseReadBytes, databaseWriteBytes].every(Number.isFinite)) throw new Error("Missing database counters");
      const row = totals.get(identifier) ?? { identifier, calls: 0, documents: 0, readBytes: 0, writeBytes: 0 };
      row.calls++;
      row.documents += databaseReadDocuments;
      row.readBytes += databaseReadBytes;
      row.writeBytes += databaseWriteBytes;
      totals.set(identifier, row);
    }
    if (events >= limit) break;
  }
} finally {
  clearTimeout(timeout);
  clearTimeout(idle);
  cli.kill();
}
if (!totals.size) throw new Error("No completion statistics. Check Convex production login and recent traffic.");
const rows = Array.from(totals.values());
const io = row => row.readBytes + row.writeBytes;
const bytes = rows.reduce((sum, row) => sum + io(row), 0);
console.log(JSON.stringify({
  events, bytes, documents: rows.reduce((sum, row) => sum + row.documents, 0),
  estimatedOverageUsd: Number.isFinite(price) && price >= 0
    ? bytes / 1e9 * price
    : { starter: bytes / 1e9 * 0.22, professional: bytes / 1e9 * 0.20 },
  functions: rows.sort((a, b) => io(b) - io(a)).slice(0, 20),
}, null, 2));
