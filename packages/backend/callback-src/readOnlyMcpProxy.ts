import type { JsonObject, JsonValue } from "./types.js";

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

function hasReadOnlyHint(tool: JsonObject): boolean {
  const annotations = tool.annotations;
  return isJsonObject(annotations) && annotations.readOnlyHint === true;
}

/**
 * Tools pass when the server marks them `readOnlyHint`, or when Eva lists
 * them as reads the server does not mark. Names are learnt from `tools/list`
 * pages; the gate knows them all after the last page.
 */
export class ReadOnlyToolGate {
  private readonly readOnly = new Set<string>();
  private readonly readTools: ReadonlySet<string>;
  private complete = false;

  constructor(readTools: Iterable<string> = []) {
    this.readTools = new Set(readTools);
  }

  private isReadOnly(tool: JsonValue): tool is JsonObject {
    if (!isJsonObject(tool)) return false;
    if (typeof tool.name === "string" && this.readTools.has(tool.name)) {
      return true;
    }
    return hasReadOnlyHint(tool);
  }

  get known(): boolean {
    return this.complete;
  }

  allows(name: string): boolean {
    return this.readOnly.has(name);
  }

  filterToolsList(message: JsonObject): JsonObject {
    const result = message.result;
    if (!isJsonObject(result) || !Array.isArray(result.tools)) return message;
    const kept = result.tools.filter((tool) => this.isReadOnly(tool));
    for (const tool of kept) {
      if (typeof tool.name === "string") this.readOnly.add(tool.name);
    }
    if (typeof result.nextCursor !== "string") this.complete = true;
    return { ...message, result: { ...result, tools: kept } };
  }
}

/** The tool result an agent sees when it calls a blocked write tool. */
export function blockedToolResult(
  id: JsonValue,
  name: string,
  serverName: string,
): JsonObject {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [
        {
          type: "text",
          text: `${serverName} is read-only in Eva, so ${name} is blocked. Turn on "Allow writes" for ${serverName} in the repo's MCP Config settings to allow it.`,
        },
      ],
    },
  };
}
