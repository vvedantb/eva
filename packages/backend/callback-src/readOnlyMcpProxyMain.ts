import {
  blockedToolResult,
  isJsonObject,
  parseJsonRpcLine,
  parseUpstreamBody,
  ReadOnlyToolGate,
} from "./readOnlyMcpProxy.js";
import type { JsonObject, JsonValue } from "./types.js";

const url = process.env.EVA_PROXY_MCP_URL;
const token = process.env.EVA_PROXY_MCP_AUTH;
const serverName = process.env.EVA_PROXY_MCP_NAME ?? "MCP";
const gate = new ReadOnlyToolGate(
  (process.env.EVA_PROXY_MCP_READ_TOOLS ?? "").split(",").filter(Boolean),
);
let sessionId: string | null = null;
let protocolVersion: string | null = null;
let internalRequestId = 0;

function send(message: JsonObject): void {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function log(message: string): void {
  process.stderr.write(`[eva-read-only-mcp ${serverName}] ${message}\n`);
}

async function post(message: JsonObject): Promise<JsonObject[]> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${token}`,
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;
  if (protocolVersion) headers["mcp-protocol-version"] = protocolVersion;
  const response = await fetch(url ?? "", {
    method: "POST",
    headers,
    body: JSON.stringify(message),
  });
  sessionId = response.headers.get("mcp-session-id") ?? sessionId;
  if (response.status === 202) return [];
  const body = await response.text();
  if (!response.ok) {
    throw new Error(
      `${serverName} MCP answered ${response.status} ${body.slice(0, 200)}`,
    );
  }
  return parseUpstreamBody(response.headers.get("content-type") ?? "", body);
}

async function learnTools(): Promise<void> {
  let cursor: string | null = null;
  do {
    internalRequestId += 1;
    const [page] = await post({
      jsonrpc: "2.0",
      id: `eva-read-only-tools-${internalRequestId}`,
      method: "tools/list",
      params: cursor ? { cursor } : {},
    });
    if (!page) return;
    const result = gate.filterToolsList(page).result;
    const next = isJsonObject(result) ? result.nextCursor : undefined;
    cursor = typeof next === "string" ? next : null;
  } while (cursor);
}

function errorResponse(id: JsonValue, message: string): JsonObject {
  return { jsonrpc: "2.0", id, error: { code: -32001, message } };
}

async function handle(message: JsonObject): Promise<void> {
  const method = typeof message.method === "string" ? message.method : null;
  const id = message.id;
  try {
    if (method === "tools/call" && id !== undefined) {
      const params = message.params;
      const name =
        isJsonObject(params) && typeof params.name === "string"
          ? params.name
          : "";
      if (!gate.known) await learnTools();
      if (!gate.allows(name)) {
        send(blockedToolResult(id, name, serverName));
        return;
      }
    }
    for (const reply of await post(message)) {
      const result = reply.result;
      if (
        method === "initialize" &&
        isJsonObject(result) &&
        typeof result.protocolVersion === "string"
      ) {
        protocolVersion = result.protocolVersion;
      }
      send(method === "tools/list" ? gate.filterToolsList(reply) : reply);
    }
  } catch (error) {
    log(String(error));
    if (method && id !== undefined) {
      send(errorResponse(id, `${serverName} MCP error: ${String(error)}`));
    }
  }
}

if (!url || !token) {
  log("EVA_PROXY_MCP_URL and EVA_PROXY_MCP_AUTH must be set");
  process.exit(1);
}

let queue = Promise.resolve();
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let newline = buffer.indexOf("\n");
  while (newline !== -1) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    for (const message of line ? parseJsonRpcLine(line) : []) {
      queue = queue.then(() => handle(message));
    }
    newline = buffer.indexOf("\n");
  }
});
process.stdin.on("end", () => {
  void queue.then(() => process.exit(0));
});
