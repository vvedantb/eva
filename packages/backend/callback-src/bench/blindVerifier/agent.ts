import { readFileSync, writeFileSync } from "node:fs";
import type { Agent } from "@cursor/sdk";

const SDK_ENTRY = "/usr/local/lib/node_modules/@cursor/sdk/dist/esm/index.js";
const COST_SETTLE_MS = 5_000;

const [caseDir, modelId, ...params] = process.argv.slice(2);
if (caseDir === undefined || modelId === undefined) {
  throw new Error("usage: agent.ts <caseDir> <modelId> [param=value...]");
}

const { Agent: CursorAgent }: { Agent: typeof Agent } = await import(SDK_ENTRY);
const agent = await CursorAgent.create({
  apiKey: process.env.CURSOR_API_KEY ?? "",
  model: {
    id: modelId,
    params: params.map((param) => {
      const [id = "", value = ""] = param.split("=");
      return { id, value };
    }),
  },
  tools: ["read", "grep", "glob", "ls"],
  local: { cwd: `${caseDir}/repo`, settingSources: [] },
});
const run = await agent.send(readFileSync(`${caseDir}/prompt.md`, "utf8"));
const toolCalls = new Set<string>();
for await (const message of run.stream()) {
  if (message.type === "tool_call") toolCalls.add(message.call_id);
}
const result = await run.wait();
await new Promise((resolve) => setTimeout(resolve, COST_SETTLE_MS));
const billed = await agent.getUsage().catch(() => null);
writeFileSync(
  `${caseDir}/result.json`,
  JSON.stringify({
    status: result.status,
    text: result.result ?? "",
    error: result.error?.message ?? null,
    durationMs: result.durationMs ?? null,
    usage: result.usage ?? null,
    costCents: billed?.cost?.rawCostCents ?? null,
    toolCalls: toolCalls.size,
  }),
);
process.exit(result.status === "finished" ? 0 : 1);
