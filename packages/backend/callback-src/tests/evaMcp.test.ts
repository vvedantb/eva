import { expect, test } from "bun:test";
import {
  buildEvaMcpServers,
  consumeEvaMcpEnvironment,
  mergeRepoMcpServers,
  parseRepoMcpConfig,
  type McpServers,
} from "../evaMcp.js";
import { ReadOnlyToolGate } from "../readOnlyMcpProxy.js";

test("buildEvaMcpServers creates the authenticated HTTP descriptor", () => {
  expect(
    buildEvaMcpServers({
      auth: "token-123",
      baseUrl: "https://example.convex.site",
    }),
  ).toEqual({
    eva: {
      type: "http",
      url: "https://example.convex.site/mcp",
      headers: { Authorization: "Bearer token-123" },
    },
  });
});

test("buildEvaMcpServers requires both environment values", () => {
  expect(buildEvaMcpServers({ auth: "token-123" })).toEqual({});
  expect(
    buildEvaMcpServers({ baseUrl: "https://example.convex.site" }),
  ).toEqual({});
  expect(buildEvaMcpServers({})).toEqual({});
});

test("consumeEvaMcpEnvironment removes credentials but hands them to trusted worker children", () => {
  const env = {
    EVA_MCP_AUTH: "token-123",
    EVA_MCP_BASE_URL: "https://example.convex.site",
  };
  const { servers, workerHandoffEnv } = consumeEvaMcpEnvironment(env);

  expect(Object.keys(servers)).toEqual(["eva"]);
  expect(Object.keys(env)).toEqual([]);
  expect(workerHandoffEnv).toEqual({
    EVA_MCP_AUTH: "token-123",
    EVA_MCP_BASE_URL: "https://example.convex.site",
  });
});

test("consumeEvaMcpEnvironment hands off nothing without full credentials", () => {
  expect(
    consumeEvaMcpEnvironment({ EVA_MCP_AUTH: "token-123" }).workerHandoffEnv,
  ).toEqual({});
  expect(consumeEvaMcpEnvironment({}).workerHandoffEnv).toEqual({});
});

test("consumeEvaMcpEnvironment builds connector servers and hands the list to workers", () => {
  Object.assign(globalThis, { EVA_READ_ONLY_MCP_PROXY_SOURCE: "" });
  const connectors = JSON.stringify([
    {
      name: "linear",
      label: "Linear",
      url: "https://mcp.linear.app/mcp",
      auth: "lin",
      readOnlyProxy: false,
    },
    {
      name: "axiom",
      label: "Axiom",
      url: "https://mcp.axiom.co/mcp",
      auth: "axi",
      readOnlyProxy: true,
      readTools: ["queryDataset", "queryMetrics"],
    },
    { name: "broken", url: "https://example.com" },
  ]);
  const env: Record<string, string | undefined> = {
    EVA_CONNECTOR_MCP: connectors,
  };
  const { servers, workerHandoffEnv } = consumeEvaMcpEnvironment(env);

  expect(servers.linear).toEqual({
    type: "http",
    url: "https://mcp.linear.app/mcp",
    headers: { Authorization: "Bearer lin" },
  });
  expect(servers.axiom).toMatchObject({
    type: "stdio",
    env: {
      EVA_PROXY_MCP_NAME: "Axiom",
      EVA_PROXY_MCP_URL: "https://mcp.axiom.co/mcp",
      EVA_PROXY_MCP_AUTH: "axi",
      EVA_PROXY_MCP_READ_TOOLS: "queryDataset,queryMetrics",
    },
  });
  expect(servers.broken).toBeUndefined();
  expect(env.EVA_CONNECTOR_MCP).toBeUndefined();
  expect(workerHandoffEnv.EVA_CONNECTOR_MCP).toBe(connectors);
});

test("ReadOnlyToolGate hides and blocks tools that are not marked or listed as reads", () => {
  const gate = new ReadOnlyToolGate(["queryDataset"]);
  const page = gate.filterToolsList({
    jsonrpc: "2.0",
    id: 1,
    result: {
      tools: [
        { name: "get_file", annotations: { readOnlyHint: true } },
        { name: "create_file", annotations: { readOnlyHint: false } },
        { name: "rename_file" },
        { name: "queryDataset", annotations: { readOnlyHint: false } },
      ],
    },
  });
  expect(page.result).toEqual({
    tools: [
      { name: "get_file", annotations: { readOnlyHint: true } },
      { name: "queryDataset", annotations: { readOnlyHint: false } },
    ],
  });
  expect(gate.known).toBe(true);
  expect(gate.allows("get_file")).toBe(true);
  expect(gate.allows("create_file")).toBe(false);
  expect(gate.allows("rename_file")).toBe(false);
  expect(gate.allows("queryDataset")).toBe(true);
});

test("parseRepoMcpConfig substitutes env vars into http and stdio servers", () => {
  const text = JSON.stringify({
    mcpServers: {
      sentry: {
        type: "http",
        url: "https://mcp.sentry.dev/mcp",
        headers: { Authorization: "Bearer ${SENTRY_TOKEN}" },
      },
      "figma-dev": {
        type: "stdio",
        command: "npx",
        args: ["-y", "figma-developer-mcp", "--stdio"],
        env: { FIGMA_API_KEY: "${FIGMA_API_KEY}" },
      },
    },
  });
  expect(
    parseRepoMcpConfig(text, { SENTRY_TOKEN: "s-1", FIGMA_API_KEY: "f-1" }),
  ).toEqual({
    servers: {
      sentry: {
        type: "http",
        url: "https://mcp.sentry.dev/mcp",
        headers: { Authorization: "Bearer s-1" },
      },
      "figma-dev": {
        type: "stdio",
        command: "npx",
        args: ["-y", "figma-developer-mcp", "--stdio"],
        env: { FIGMA_API_KEY: "f-1" },
      },
    },
    warnings: [],
  });
});

test("parseRepoMcpConfig infers the type and defaults optional fields", () => {
  const text = JSON.stringify({
    mcpServers: {
      local: { command: "./bin/mcp" },
      remote: { url: "https://example.com/mcp" },
      events: { type: "sse", url: "https://example.com/sse" },
    },
  });
  expect(parseRepoMcpConfig(text, {}).servers).toEqual({
    local: { type: "stdio", command: "./bin/mcp", args: [], env: {} },
    remote: { type: "http", url: "https://example.com/mcp", headers: {} },
    events: { type: "sse", url: "https://example.com/sse", headers: {} },
  });
});

test("parseRepoMcpConfig skips a server with a missing or empty env var", () => {
  const text = JSON.stringify({
    mcpServers: {
      a: { url: "https://a.dev/mcp", headers: { Authorization: "${A_TOKEN}" } },
      b: { command: "run", args: ["--key", "${B_KEY}"] },
      c: { command: "ok" },
    },
  });
  const { servers, warnings } = parseRepoMcpConfig(text, { B_KEY: "" });
  expect(Object.keys(servers)).toEqual(["c"]);
  expect(warnings).toEqual([
    "skipped server a: missing env var A_TOKEN",
    "skipped server b: missing env var B_KEY",
  ]);
});

test("parseRepoMcpConfig skips invalid servers and survives invalid JSON", () => {
  const text = JSON.stringify({
    mcpServers: {
      bad: { type: "ws", url: "wss://x" },
      empty: {},
      args: { command: "x", args: [1] },
    },
  });
  const parsed = parseRepoMcpConfig(text, {});
  expect(parsed.servers).toEqual({});
  expect(parsed.warnings).toHaveLength(3);

  expect(parseRepoMcpConfig("{ nope", {})).toEqual({
    servers: {},
    warnings: ["invalid JSON or missing mcpServers object"],
  });
});

test("mergeRepoMcpServers drops repo entries only for eva and injected connectors", () => {
  const eva: McpServers = {
    eva: {
      type: "http",
      url: "https://eva.dev/mcp",
      headers: { Authorization: "Bearer eva" },
    },
    sentry: {
      type: "http",
      url: "https://mcp.sentry.dev/mcp/acme",
      headers: { Authorization: "Bearer sen" },
    },
  };
  const repoLinear: McpServers = {
    linear: { type: "http", url: "https://mcp.linear.app/mcp", headers: {} },
  };
  const { servers, warnings } = mergeRepoMcpServers(eva, {
    eva: { type: "stdio", command: "fake-eva", args: [], env: {} },
    sentry: { type: "stdio", command: "npx", args: ["sentry"], env: {} },
    ...repoLinear,
  });
  expect(servers).toEqual({ ...repoLinear, ...eva });
  expect(warnings).toEqual([
    "skipped server eva: Eva provides eva",
    "skipped server sentry: Eva provides sentry",
  ]);
});
