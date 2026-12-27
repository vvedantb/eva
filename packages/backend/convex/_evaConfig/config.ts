import { z } from "zod";
import { normalizePath } from "../repoUtils";

export const EVA_CONFIG_PATH = ".eva/config.json";
export const EVA_MCP_PATH = ".eva/mcp.json";

const commandsSchema = z.array(z.string().trim().min(1));
const commandListSchema = commandsSchema.default([]);

const snapshotCommandsSchema = z
  .object({
    build: commandListSchema,
    seed: commandListSchema,
    computerSeed: commandsSchema.optional(),
  })
  .strict();

const evaAppSchema = z
  .object({
    path: z.string().default(""),
    dev: z
      .object({
        command: z.string().trim().min(1).optional(),
        port: z.number().int().min(1).max(65535).optional(),
      })
      .strict()
      .optional(),
    startup: commandListSchema,
    sync: commandListSchema,
    background: commandListSchema,
    stop: commandListSchema,
    snapshot: snapshotCommandsSchema.optional(),
  })
  .strict();

const evaConfigSchema = z
  .object({
    $schema: z.string().optional(),
    version: z.literal(1),
    snapshot: snapshotCommandsSchema.prefault({}),
    apps: z.array(evaAppSchema).min(1),
  })
  .strict();

export type EvaConfig = z.infer<typeof evaConfigSchema>;

export type EvaApp = z.infer<typeof evaAppSchema>;
export type EvaSnapshotCommands = z.infer<typeof snapshotCommandsSchema>;

export function appSnapshotCommands(
  config: EvaConfig,
  app: EvaApp | null,
): EvaSnapshotCommands {
  return app?.snapshot ?? config.snapshot;
}

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function formatZodError(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const at = issue.path.length > 0 ? issue.path.join(".") : "(root)";
      return `${at}: ${issue.message}`;
    })
    .join("; ");
}

function jsonText<T extends z.ZodTypeAny>(schema: T) {
  return z
    .string()
    .transform((text, ctx) => {
      try {
        return JSON.parse(text);
      } catch (error) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: error instanceof Error ? error.message : "invalid JSON",
        });
        return z.NEVER;
      }
    })
    .pipe(schema);
}

const evaConfigTextSchema = jsonText(evaConfigSchema);

export function parseEvaConfig(text: string): ParseResult<EvaConfig> {
  const parsed = evaConfigTextSchema.safeParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      error: `${EVA_CONFIG_PATH}: ${formatZodError(parsed.error)}`,
    };
  }
  const paths = parsed.data.apps.map((app) => normalizeAppPath(app.path));
  const duplicate = paths.find((path, i) => paths.indexOf(path) !== i);
  if (duplicate !== undefined) {
    return {
      ok: false,
      error: `${EVA_CONFIG_PATH}: apps: duplicate path "${duplicate}"`,
    };
  }
  return { ok: true, value: parsed.data };
}

export function normalizeAppPath(path: string | undefined): string {
  if (!path) return "";
  const withoutDot = path.trim().replace(/^\.(?:\/+|$)/, "");
  return normalizePath(withoutDot) ?? "";
}

export function findEvaApp(
  config: EvaConfig,
  rootDirectory: string | undefined,
): EvaApp | null {
  const target = normalizeAppPath(rootDirectory);
  return (
    config.apps.find((app) => normalizeAppPath(app.path) === target) ?? null
  );
}

const mcpServerSchema = z.union([
  z.object({
    type: z.enum(["http", "sse"]).optional(),
    url: z.string().min(1),
  }),
  z.object({
    type: z.literal("stdio").optional(),
    command: z.string().min(1),
    args: z.array(z.string()).optional(),
  }),
]);

const mcpFileTextSchema = jsonText(
  z.object({ mcpServers: z.record(z.string(), mcpServerSchema) }),
);

export type EvaMcpServerSummary = {
  name: string;
  kind: "http" | "stdio";
  target: string;
};

const RESERVED_MCP_SERVER_NAMES = new Set(["eva"]);

export function parseEvaMcpSummary(
  text: string,
): ParseResult<EvaMcpServerSummary[]> {
  const parsed = mcpFileTextSchema.safeParse(text);
  if (!parsed.success) {
    return {
      ok: false,
      error: `${EVA_MCP_PATH}: ${formatZodError(parsed.error)}`,
    };
  }
  const servers = Object.entries(parsed.data.mcpServers)
    .filter(([name]) => !RESERVED_MCP_SERVER_NAMES.has(name))
    .map(
    ([name, server]): EvaMcpServerSummary =>
      "url" in server
        ? { name, kind: "http", target: server.url }
        : {
            name,
            kind: "stdio",
            target: [server.command, ...(server.args ?? [])].join(" "),
          },
  );
  return { ok: true, value: servers };
}

function hashPayload(payload: string): string {
  let hash = 5381;
  for (let i = 0; i < payload.length; i++) {
    hash = (hash * 33) ^ payload.charCodeAt(i);
  }
  return `fp-${(hash >>> 0).toString(36)}-${payload.length}`;
}

export function computeSeedFingerprint(input: {
  build: ReadonlyArray<string>;
  seed: ReadonlyArray<string>;
  background: ReadonlyArray<string>;
  stop: ReadonlyArray<string>;
}): string {
  return hashPayload(
    JSON.stringify({
      build: input.build,
      seed: input.seed,
      background: input.background,
      stop: input.stop,
    }),
  );
}

export function computeStartupFingerprint(
  startup: ReadonlyArray<string>,
): string {
  return hashPayload(JSON.stringify({ startup }));
}

export function evaAppFingerprints(
  config: EvaConfig,
  app: EvaApp,
): { seed: string; startup: string } {
  const snapshot = appSnapshotCommands(config, app);
  return {
    seed: computeSeedFingerprint({
      build: snapshot.build,
      seed: snapshot.seed,
      background: app.background,
      stop: app.stop,
    }),
    startup: computeStartupFingerprint(app.startup),
  };
}

export type ConvexAppCommands = {
  rootDirectory?: string;
  devCommand?: string;
  devPort?: number;
  startupCommands?: string[];
  backgroundCommands?: string[];
  stopCommands?: string[];
  buildCommands?: string[];
  seedCommands?: string[];
  computerSeedCommands?: string[];
};

export function buildEvaConfigDraft(
  apps: ReadonlyArray<ConvexAppCommands>,
): string {
  const entries = apps
    .map((app) => ({
      path: normalizeAppPath(app.rootDirectory),
      ...(app.devCommand || app.devPort
        ? {
            dev: {
              ...(app.devCommand ? { command: app.devCommand } : {}),
              ...(app.devPort ? { port: app.devPort } : {}),
            },
          }
        : {}),
      startup: app.startupCommands ?? [],
      sync: [],
      background: app.backgroundCommands ?? [],
      stop: app.stopCommands ?? [],
      ...(app.buildCommands?.length ||
      app.seedCommands?.length ||
      app.computerSeedCommands?.length
        ? {
            snapshot: {
              build: app.buildCommands ?? [],
              seed: app.seedCommands ?? [],
              ...(app.computerSeedCommands?.length
                ? { computerSeed: app.computerSeedCommands }
                : {}),
            },
          }
        : {}),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return `${JSON.stringify(
    {
      version: 1,
      apps:
        entries.length > 0
          ? entries
          : [{ path: "", startup: [], sync: [], background: [], stop: [] }],
    },
    null,
    2,
  )}\n`;
}
