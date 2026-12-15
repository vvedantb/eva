import { z } from "zod";

const rpcIdSchema = z.union([z.string(), z.number()]);
type RpcId = z.infer<typeof rpcIdSchema>;

const rpcMessageSchema = z.looseObject({
  jsonrpc: z.literal("2.0").optional(),
  id: rpcIdSchema.optional(),
  method: z.string().optional(),
  params: z.looseObject({ name: z.string().optional() }).optional(),
  result: z
    .looseObject({
      tools: z
        .array(
          z.looseObject({
            name: z.string(),
            annotations: z
              .looseObject({ readOnlyHint: z.boolean().optional() })
              .optional(),
          }),
        )
        .optional(),
      nextCursor: z.string().optional(),
    })
    .optional(),
});
export type RpcMessage = z.infer<typeof rpcMessageSchema>;
type Tool = NonNullable<NonNullable<RpcMessage["result"]>["tools"]>[number];

function parseMessages(text: string): RpcMessage[] {
  let json: z.core.util.JSONType;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const items = Array.isArray(json) ? json : [json];
  return items.flatMap((item) => {
    const parsed = rpcMessageSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/** JSON-RPC messages in a request body: one message or a batch. */
export function parseRpcBody(body: string): {
  messages: RpcMessage[];
  batch: boolean;
} {
  return { messages: parseMessages(body), batch: body.trimStart().startsWith("[") };
}

/** Messages in a Streamable HTTP reply: one JSON body or an SSE stream. */
export function parseUpstreamBody(
  contentType: string,
  body: string,
): RpcMessage[] {
  if (!body.trim()) return [];
  if (!contentType.includes("text/event-stream")) return parseMessages(body);
  return body.split(/\r?\n\r?\n/).flatMap((event) => {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    return data ? parseMessages(data) : [];
  });
}

/**
 * A tool passes when the server marks it `readOnlyHint`, or when Eva lists it
 * as a read the server does not mark (`readTools`).
 */
export function isReadTool(tool: Tool, readTools: readonly string[]): boolean {
  return (
    readTools.includes(tool.name) || tool.annotations?.readOnlyHint === true
  );
}

/** A `tools/list` reply with every write tool removed. */
export function filterToolsList(
  message: RpcMessage,
  readTools: readonly string[],
): RpcMessage {
  const tools = message.result?.tools;
  if (!message.result || !tools) return message;
  return {
    ...message,
    result: {
      ...message.result,
      tools: tools.filter((tool) => isReadTool(tool, readTools)),
    },
  };
}

/** The tool result an agent sees when it calls a blocked write tool. */
export function blockedToolResult(
  id: RpcId,
  name: string,
  label: string,
): RpcMessage {
  return {
    jsonrpc: "2.0",
    id,
    result: {
      isError: true,
      content: [
        {
          type: "text",
          text: `${label} is read-only in Eva, so ${name} is blocked. Turn on "Allow writes" for ${label} in the repo's MCP Config settings to allow it.`,
        },
      ],
    },
  };
}
