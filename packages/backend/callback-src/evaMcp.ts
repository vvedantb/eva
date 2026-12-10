import { existsSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { WORK_DIR } from "./config.js";
import { paperWritesAllowed } from "./paperMcpProxy.js";
import type { JsonObject, JsonValue } from "./types.js";
import { log, tryParseJson } from "./utils.js";

export type McpServerDefinition =
  | { type: "http"; url: string; headers: Record<string, string> }
  | { type: "sse"; url: string; headers: Record<string, string> }
  | {
      type: "stdio";
      command: string;
      args: string[];
      env: Record<string, string>;
    };

export type McpServers = Record<string, McpServerDefinition>;

type EvaMcpEnvironment = {
  EVA_MCP_AUTH?: string;
  EVA_MCP_BASE_URL?: string;
  LINEAR_MCP_AUTH?: string;
  LINEAR_MCP_URL?: string;
  FIGMA_MCP_AUTH?: string;
  FIGMA_MCP_URL?: string;
  PAPER_MCP_AUTH?: string;
  PAPER_MCP_URL?: string;
};

const LINEAR_MCP_DEFAULT_URL = "https://mcp.linear.app/mcp";
const FIGMA_MCP_DEFAULT_URL = "https://mcp.figma.com/mcp";
const PAPER_MCP_DEFAULT_URL = "https://mcp.paper.design";

declare const EVA_PAPER_MCP_PROXY_SOURCE: string;

function readOnlyPaperServer(url: string, auth: string): McpServerDefinition {
  const scriptPath = join(tmpdir(), "eva-paper-mcp-proxy.mjs");
  writeFileSync(scriptPath, EVA_PAPER_MCP_PROXY_SOURCE, { mode: 0o700 });
  return {
    type: "stdio",
    command: process.execPath,
    args: [scriptPath],
    env: { PAPER_MCP_URL: url, PAPER_MCP_AUTH: auth },
  };
}

export function buildEvaMcpServers({
  auth,
  baseUrl,
}: {
  auth?: string;
  baseUrl?: string;
}): McpServers {
  if (!auth || !baseUrl) return {};
  return {
    eva: {
      type: "http",
      url: `${baseUrl}/mcp`,
      headers: { Authorization: `Bearer ${auth}` },
    },
  };
}

function takeBearerServer(
  env: EvaMcpEnvironment,
  name: string,
  authKey: keyof EvaMcpEnvironment,
  urlKey: keyof EvaMcpEnvironment,
  fallbackUrl: string,
): { servers: McpServers; handoff: Record<string, string> } {
  const auth = env[authKey];
  const url = env[urlKey] || (auth ? fallbackUrl : undefined);
  delete env[authKey];
  delete env[urlKey];
  if (!auth || !url) return { servers: {}, handoff: {} };
  return {
    servers: {
      [name]: {
        type: "http",
        url,
        headers: { Authorization: `Bearer ${auth}` },
      },
    },
    handoff: {
      [authKey]: auth,
      [urlKey]: url,
    },
  };
}

export function consumeEvaMcpEnvironment(
  env: EvaMcpEnvironment & Record<string, string | undefined>,
): {
  servers: McpServers;
  workerHandoffEnv: Record<string, string>;
} {
  const eva = buildEvaMcpServers({
    auth: env.EVA_MCP_AUTH,
    baseUrl: env.EVA_MCP_BASE_URL,
  });
  const evaAuth = env.EVA_MCP_AUTH;
  const evaBase = env.EVA_MCP_BASE_URL;
  delete env.EVA_MCP_AUTH;
  delete env.EVA_MCP_BASE_URL;

  const linear = takeBearerServer(
    env,
    "linear",
    "LINEAR_MCP_AUTH",
    "LINEAR_MCP_URL",
    LINEAR_MCP_DEFAULT_URL,
  );
  const figma = takeBearerServer(
    env,
    "figma",
    "FIGMA_MCP_AUTH",
    "FIGMA_MCP_URL",
    FIGMA_MCP_DEFAULT_URL,
  );
  const paper = takeBearerServer(
    env,
    "paper",
    "PAPER_MCP_AUTH",
    "PAPER_MCP_URL",
    PAPER_MCP_DEFAULT_URL,
  );
  const paperAuth = paper.handoff.PAPER_MCP_AUTH;
  const paperUrl = paper.handoff.PAPER_MCP_URL;
  if (paperAuth && paperUrl && !paperWritesAllowed(env)) {
    paper.servers.paper = readOnlyPaperServer(paperUrl, paperAuth);
  }

  return {
    servers: {
      ...eva,
      ...linear.servers,
      ...figma.servers,
      ...paper.servers,
    },
    workerHandoffEnv: {
      ...(evaAuth && evaBase
        ? { EVA_MCP_AUTH: evaAuth, EVA_MCP_BASE_URL: evaBase }
        : {}),
      ...linear.handoff,
      ...figma.handoff,
      ...paper.handoff,
    },
  };
}

const RESERVED_MCP_SERVER_NAMES = new Set(["eva", "linear", "figma", "paper"]);

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

class SkipServer extends Error {}

function substituteVars(
  value: string,
  env: Record<string, string | undefined>,
): string {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => {
    const resolved = env[name];
    if (!resolved) throw new SkipServer("missing env var " + name);
    return resolved;
  });
}

function stringRecord(
  value: JsonValue | undefined,
  field: string,
  env: Record<string, string | undefined>,
): Record<string, string> {
  if (value === undefined) return {};
  if (!isJsonObject(value)) throw new SkipServer(field + " must be an object");
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      throw new SkipServer(field + "." + key + " must be a string");
    }
    out[key] = substituteVars(entry, env);
  }
  return out;
}

function parseRepoMcpServer(
  raw: JsonValue,
  env: Record<string, string | undefined>,
): McpServerDefinition {
  if (!isJsonObject(raw)) throw new SkipServer("entry must be an object");
  const { type, url, command, args } = raw;
  const kind =
    type ?? (command !== undefined ? "stdio" : url !== undefined ? "http" : "");
  if (kind === "http" || kind === "sse") {
    if (typeof url !== "string") throw new SkipServer("url must be a string");
    return {
      type: kind,
      url: substituteVars(url, env),
      headers: stringRecord(raw.headers, "headers", env),
    };
  }
  if (kind === "stdio") {
    if (typeof command !== "string") {
      throw new SkipServer("command must be a string");
    }
    if (args !== undefined && !Array.isArray(args)) {
      throw new SkipServer("args must be an array");
    }
    return {
      type: "stdio",
      command: substituteVars(command, env),
      args: (args ?? []).map((arg) => {
        if (typeof arg !== "string") throw new SkipServer("args must be strings");
        return substituteVars(arg, env);
      }),
      env: stringRecord(raw.env, "env", env),
    };
  }
  throw new SkipServer("unsupported type " + JSON.stringify(type));
}

/**
 * Parses a repo's committed `.eva/mcp.json` (Claude `.mcp.json` shape) and
 * fills `${VAR}` placeholders from `env`. Never throws: a bad file or server is
 * dropped with a warning so a typo cannot fail the launch.
 */
export function parseRepoMcpConfig(
  text: string,
  env: Record<string, string | undefined>,
): { servers: McpServers; warnings: string[] } {
  const parsed = tryParseJson(text);
  if (!isJsonObject(parsed) || !isJsonObject(parsed.mcpServers)) {
    return {
      servers: {},
      warnings: ["invalid JSON or missing mcpServers object"],
    };
  }
  const servers: McpServers = {};
  const warnings: string[] = [];
  for (const [name, raw] of Object.entries(parsed.mcpServers)) {
    try {
      servers[name] = parseRepoMcpServer(raw, env);
    } catch (error) {
      if (!(error instanceof SkipServer)) throw error;
      warnings.push("skipped server " + name + ": " + error.message);
    }
  }
  return { servers, warnings };
}

/**
 * Repo servers first, Eva's after, so the reserved names always win. Dropped
 * repo entries are reported rather than silently shadowed.
 */
export function mergeRepoMcpServers(
  evaServers: McpServers,
  repoServers: McpServers,
): { servers: McpServers; warnings: string[] } {
  const kept: McpServers = {};
  const warnings: string[] = [];
  for (const [name, server] of Object.entries(repoServers)) {
    if (RESERVED_MCP_SERVER_NAMES.has(name)) {
      warnings.push("skipped server " + name + ": name is reserved for Eva");
    } else {
      kept[name] = server;
    }
  }
  return { servers: { ...kept, ...evaServers }, warnings };
}

const REPO_MCP_PATH = join(WORK_DIR, ".eva", "mcp.json");
/**
 * True when the repo commits `.eva/mcp.json`, even an empty one. Only then does
 * Eva own the repo's MCP set; otherwise the repo's own `.mcp.json` still loads.
 */
export const hasRepoMcpFile = existsSync(REPO_MCP_PATH);

function loadRepoMcpServers(evaServers: McpServers): McpServers {
  if (!hasRepoMcpFile) return evaServers;
  let text: string;
  try {
    text = readFileSync(REPO_MCP_PATH, "utf8");
  } catch (error) {
    log(".eva/mcp.json unreadable: " + String(error));
    return evaServers;
  }
  const repo = parseRepoMcpConfig(text, process.env);
  const merged = mergeRepoMcpServers(evaServers, repo.servers);
  for (const warning of [...repo.warnings, ...merged.warnings]) {
    log(".eva/mcp.json: " + warning);
  }
  return merged.servers;
}

const consumed = consumeEvaMcpEnvironment(process.env);
export const evaMcpServers = loadRepoMcpServers(consumed.servers);
/**
 * The scrubbed transport variables, re-exported for spawning a trusted child
 * that runs this same callback bundle (the disposable Cursor turn worker).
 * Without this handoff the worker re-imports this module, finds the variables
 * already deleted from the inherited environment, and silently runs the whole
 * turn without the eva MCP server. The child's own module load consumes and
 * deletes them again before any agent tools spawn, so the token still never
 * reaches untrusted processes.
 */
export const evaMcpWorkerHandoffEnv = consumed.workerHandoffEnv;
export const hasEvaMcpConfig = Object.keys(evaMcpServers).length > 0;
