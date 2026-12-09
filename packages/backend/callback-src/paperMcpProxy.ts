import type { JsonObject, JsonValue } from "./types.js";

export const PAPER_ALLOW_WRITES_ENV = "PAPER_MCP_ALLOW_WRITES";

export function paperWritesAllowed(
  env: Record<string, string | undefined>,
): boolean {
  return env[PAPER_ALLOW_WRITES_ENV] === "1";
}

export function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text: string): JsonValue | undefined {
  try {
    const parsed: JsonValue = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

/** JSON-RPC messages in one stdin line: a single message or a batch. */
export function parseJsonRpcLine(line: string): JsonObject[] {
  const parsed = parseJson(line);
  if (Array.isArray(parsed)) return parsed.filter(isJsonObject);
  return isJsonObject(parsed) ? [parsed] : [];
}

/** Messages in a Streamable HTTP reply: one JSON object or an SSE stream. */
export function parseUpstreamBody(
  contentType: string,
  body: string,
): JsonObject[] {
  if (!body.trim()) return [];
  if (!contentType.includes("text/event-stream")) {
    return parseJsonRpcLine(body);
  }
  return body.split(/\r?\n\r?\n/).flatMap((event) => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    return data ? parseJsonRpcLine(data) : [];
  });
}

function isReadOnlyTool(tool: JsonValue): tool is JsonObject {
  if (!isJsonObject(tool)) return false;
  const annotations = tool.annotations;
  return isJsonObject(annotations) && annotations.readOnlyHint === true;
}

/**
 * Paper tools pass only when Paper marks them `readOnlyHint`. Names are
 * learnt from `tools/list` pages; the gate knows them all after the last page.
 */
export class ReadOnlyToolGate {
  private readonly readOnly = new Set<string>();
  private complete = false;

  get known(): boolean {
    return this.complete;
  }

  allows(name: string): boolean {
    return this.readOnly.has(name);
  }

  filterToolsList(message: JsonObject): JsonObject {
    const result = message.result;
    if (!isJsonObject(result) || !Array.isArray(result.tools)) return message;
    const kept = result.tools.filter(isReadOnlyTool);
    for (const tool of kept) {
      if (typeof tool.name === "string") this.readOnly.add(tool.name);
    }
    if (typeof result.nextCursor !== "string") this.complete = true;
    return { ...message, result: { ...result, tools: kept } };
  }
}

/** The tool result an agent sees when it calls a Paper write tool. */
export function blockedToolResult(id: JsonValue, name: string): JsonObject {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [
        {
          type: "text",
          text: `Paper is read-only in Eva, so ${name} is blocked. Set ${PAPER_ALLOW_WRITES_ENV}=1 in the repo or team env vars to allow Paper write tools.`,
        },
      ],
    },
  };
}
