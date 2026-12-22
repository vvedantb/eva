import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ActionCtx } from "../../convex/_generated/server";
import { resolveExperimentalFlags } from "../../convex/_auth/experimentalFlags";
import { codeModeTools } from "../../convex/_mcp/codeModeTools";
import { evaMcpServerInfo } from "../../convex/mcp/serverInfo";
import { buildVisibleTools } from "../../convex/mcp/tools";
import { BENCH_FACTS } from "./placeholders";

const UNAVAILABLE = "Eva backend is not available in this benchmark.";

function unavailable(): never {
  throw new Error(UNAVAILABLE);
}

const offlineCtx: ActionCtx = {
  runQuery: unavailable,
  runMutation: unavailable,
  runAction: unavailable,
  vectorSearch: unavailable,
  scheduler: { runAfter: unavailable, runAt: unavailable, cancel: unavailable },
  auth: { getUserIdentity: unavailable },
  storage: {
    get: unavailable,
    store: unavailable,
    getUrl: unavailable,
    getMetadata: unavailable,
    generateUploadUrl: unavailable,
    delete: unavailable,
  },
  meta: {
    getFunctionMetadata: unavailable,
    getDeploymentMetadata: unavailable,
    getRequestMetadata: unavailable,
  },
};

const tools = buildVisibleTools(
  {
    clerkUserId: BENCH_FACTS.clerkUserId,
    scopedRepoId: BENCH_FACTS.repoId,
    entityId: BENCH_FACTS.sessionId,
    entityKind: "session",
    chatId: BENCH_FACTS.chatId,
    ...(process.env.EVAL_MCP_PROJECT_ID
      ? { owner: { kind: "project" as const, projectId: process.env.EVAL_MCP_PROJECT_ID } }
      : {}),
  },
  offlineCtx,
  resolveExperimentalFlags(null).askTeammates,
);

const server = new McpServer(evaMcpServerInfo(undefined));
for (const tool of [...tools, ...codeModeTools(tools)]) {
  server.tool(tool.name, tool.description, tool.inputShape, async () => ({
    isError: true,
    content: [{ type: "text", text: UNAVAILABLE }],
  }));
}
await server.connect(new StdioServerTransport());
