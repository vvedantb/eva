import { expect, test } from "bun:test";
import { mcpFixture } from "../tests/_helpers/mcpFixture";

test("MCP setup latency and discovery work", async () => {
  const { request, discoveries } = await mcpFixture();
  const data: Record<string, number[]> = {};
  async function measure(key: string, method: string, params: object, expected: string, discovery: boolean) {
    const samples = [];
    for (let i = 0; i <= 20; i++) {
      const before = discoveries();
      const start = performance.now();
      const response = await request(method, params);
      const elapsed = performance.now() - start;
      expect(response.status).toBe(200);
      expect(response.body).toContain(expected);
      expect(discoveries() - before).toBe(discovery ? 1 : 0);
      if (i) samples.push(elapsed);
      if (method === "tools/list") {
        expect(response.body).toContain('"name":"execute"');
        data["mcp.catalogKiB"] = [Buffer.byteLength(response.body) / 1024];
      }
    }
    data["mcp." + key] = samples;
  }
  await measure("ping", "ping", {}, '"result":{}', false);
  await measure("direct", "tools/call", {
    name: "get_document", arguments: { id: "-" },
  }, "Invalid document ID format", false);
  await measure("initialize", "initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "bench", version: "1" },
  }, '"listChanged":true', false);
  await measure("list", "tools/list", {}, '"name":"get_document"', true);
  await measure("search", "tools/call", {
    name: "search_tools", arguments: { query: "get_document" },
  }, "Get a single document", true);
  if (process.env.EVA_MCP_SAMPLES) await Bun.write(process.env.EVA_MCP_SAMPLES, JSON.stringify(data));
}, 30000);
