import { appendFileSync, readFileSync } from "fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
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
    owner: process.env.EVAL_MCP_PROJECT_ID
      ? { kind: "project", projectId: process.env.EVAL_MCP_PROJECT_ID }
      : { kind: "session", sessionId: BENCH_FACTS.sessionId },
  },
  offlineCtx,
  resolveExperimentalFlags(null).askTeammates,
);

const cannedResponsesSchema = z.record(z.string(), z.union([z.string(), z.object({ error: z.string() })]));
const canned = process.env.EVAL_MCP_RESPONSES_FILE
  ? cannedResponsesSchema.parse(JSON.parse(readFileSync(process.env.EVAL_MCP_RESPONSES_FILE, "utf8")))
  : {};

function reply(name: string, input: object) {
  if (process.env.EVAL_MCP_LOG_FILE) {
    appendFileSync(process.env.EVAL_MCP_LOG_FILE, JSON.stringify({ name, input }) + "\n");
  }
  const skill = "name" in input ? canned[`${name}:${String(input.name)}`] : undefined;
  const response = skill ?? canned[name] ?? { error: UNAVAILABLE };
  return typeof response === "string"
    ? { content: [{ type: "text" as const, text: response }] }
    : { isError: true, content: [{ type: "text" as const, text: response.error }] };
}

async function runAgainstCannedReplies(code: string) {
  const scriptTools = new Proxy({}, {
    get: (_target, name) => async (input: object = {}) => {
      const result = reply(String(name), input);
      const [{ text }] = result.content;
      if ("isError" in result) throw new Error(text);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    },
  });
  try {
    const result = await new Function("tools", `return (async () => {${code}\n})()`)(scriptTools);
    return { content: [{ type: "text" as const, text: JSON.stringify({ result }) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text" as const, text: String(error) }] };
  }
}

const server = new McpServer(evaMcpServerInfo(undefined));
for (const tool of [...tools, ...codeModeTools(tools)]) {
  server.tool(tool.name, tool.description, tool.inputShape, async (input) =>
    tool.name === "execute" && "code" in input ? await runAgainstCannedReplies(String(input.code)) : reply(tool.name, input));
}
await server.connect(new StdioServerTransport());
