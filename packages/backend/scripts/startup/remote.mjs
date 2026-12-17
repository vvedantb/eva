import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";
import { Sandbox } from "@vercel/sandbox";

if (!process.env.VERCEL_OIDC_TOKEN && existsSync(".env.local")) {
  const token = parseEnv(readFileSync(".env.local", "utf8")).VERCEL_OIDC_TOKEN;
  if (token) process.env.VERCEL_OIDC_TOKEN = token;
}
const credentials = process.env.VERCEL_TOKEN ? {
  token: process.env.VERCEL_TOKEN,
  teamId: process.env.VERCEL_TEAM_ID,
  projectId: process.env.VERCEL_PROJECT_ID,
} : {};
const proxy = execFileSync(process.env.BUN || "bun", [
  fileURLToPath(new URL("proxy.ts", import.meta.url)), "https://example.invalid",
]);
const vite = JSON.parse(readFileSync(new URL("../../../../apps/web/node_modules/vite/package.json", import.meta.url))).version;
if (!/^\d+\.\d+\.\d+$/.test(vite)) throw new Error("Expected a pinned Vite release");
const budgets = { create: 30000, workspace: 10000, wake: 30000, devToPreview: 12000, editToResponse: 5000 };
async function measure(name, operation) {
  const start = performance.now();
  const result = await operation();
  const ms = Math.round(performance.now() - start);
  console.log(JSON.stringify({ name, ms, budgetMs: budgets[name] }));
  if (ms > budgets[name]) process.exitCode = 1;
  return result;
}

async function run() {
  const box = await measure("create", () => Sandbox.create({
    ...credentials, persistent: true, timeout: 180000, ports: [], runtime: "node24",
  }));
  let active = box;
  try {
    async function shell(script) {
      const result = await active.runCommand({ cmd: "bash", args: ["-ec", script], signal: AbortSignal.timeout(75000) });
      if (result.exitCode !== 0) throw new Error("Remote command failed with exit " + result.exitCode);
    }
    await measure("workspace", async () => {
      await active.writeFiles([
        { path: "proxy.mjs", content: proxy },
        { path: "index.html", content: Buffer.from("<body>eva-bench-ready</body>") },
      ]);
      await shell("git init -q && git add index.html && git -c user.name=Benchmark -c user.email=bench@example.invalid commit -qm init && git status --porcelain");
    });
    await shell("npm install --ignore-scripts --no-audit --no-fund --save-exact vite@" + vite);
    await active.stop();
    await measure("wake", async () => {
      active = await Sandbox.get({ ...credentials, name: box.name, resume: true });
      await shell("test -f index.html && git rev-parse HEAD");
    });
    const ready = marker => shell("for i in {1..200}; do if curl -fsS --max-time 1 http://127.0.0.1:3000/ | grep -q " + marker + "; then exit 0; fi; sleep .05; done; exit 1");
    await measure("devToPreview", async () => {
      await active.runCommand({
        cmd: "bash", args: ["-ec", "EVA_PROXY_SESSION_SECRET=$(openssl rand -hex 32) EVA_PREVIEW_PROXY_PORT=3000 EVA_PREVIEW_TARGET_PORT=5173 node proxy.mjs & exec node_modules/.bin/vite --host 127.0.0.1 --port 5173 --strictPort"],
        detached: true,
      });
      await ready("eva-bench-ready");
    });
    await measure("editToResponse", async () => {
      await active.writeFiles([{ path: "index.html", content: Buffer.from("<body>eva-bench-updated</body>") }]);
      await ready("eva-bench-updated");
    });
  } finally {
    await active.delete({ deleteOrphanSnapshots: true });
    console.log("Deleted benchmark sandbox and its unreferenced snapshots");
  }
}
run().catch(error => {
  console.error("Remote benchmark failed", error.name, error.status ?? error.statusCode ?? "");
  process.exitCode = 1;
});
