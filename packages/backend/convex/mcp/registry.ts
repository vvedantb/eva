import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

const ALWAYS_LOAD_META_KEY = "anthropic/alwaysLoad";

export function registerFlatTool(
  server: McpServer,
  name: string,
  description: string,
  inputShape: z.ZodRawShape,
  alwaysLoad: boolean,
  callback: (args: Record<string, unknown>) => Promise<CallToolResult>,
): void {
  server.registerTool(
    name,
    {
      description,
      inputSchema: inputShape,
      ...(alwaysLoad ? { _meta: { [ALWAYS_LOAD_META_KEY]: true } } : {}),
    },
    callback,
  );
}

export interface EvaTool {
  readonly name: string;
  readonly description: string;
  readonly mutating: boolean;
  readonly alwaysLoad: boolean;
  readonly inputShape: z.ZodRawShape;
  readonly registerFlat: (server: McpServer) => void;
  readonly invoke: (argsJson: string) => Promise<CallToolResult>;
}

export function defineTool<Shape extends z.ZodRawShape>(def: {
  name: string;
  description: string;
  mutating: boolean;
  alwaysLoad?: boolean;
  input: Shape;
  handler: (args: z.output<z.ZodObject<Shape>>) => Promise<CallToolResult>;
}): EvaTool {
  let cached: z.ZodObject<Shape> | undefined;
  const schema = () => (cached ??= z.object(def.input));
  const inputShape: z.ZodRawShape = def.input;
  return {
    name: def.name,
    description: def.description,
    mutating: def.mutating,
    alwaysLoad: def.alwaysLoad ?? false,
    inputShape,
    registerFlat: (server) => {
      registerFlatTool(server, def.name, def.description, inputShape, def.alwaysLoad ?? false, (args) =>
        def.handler(schema().parse(args)),
      );
    },
    invoke: (argsJson) => def.handler(schema().parse(JSON.parse(argsJson))),
  };
}

export function mountFlat(server: McpServer, tools: readonly EvaTool[]): void {
  for (const tool of tools) tool.registerFlat(server);
}
