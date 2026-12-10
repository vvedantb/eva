import { extractBearerToken } from "@vvedantb/server";
import { z } from "zod";
import { internal } from "../_generated/api";
import { httpAction, type ActionCtx } from "../_generated/server";
import { authenticateMcpToken, isInternalToken } from "../mcp/authenticate";
import {
  CONNECTOR_GATEWAY_PATH_PREFIX,
  type ConnectorUpstream,
} from "./launchEntry";
import { CONNECTOR_PROVIDERS, CONNECTORS } from "./providers";
import {
  blockedToolResult,
  filterToolsList,
  isReadTool,
  parseRpcBody,
  parseUpstreamBody,
  type RpcMessage,
} from "./readOnlyGate";

const providerSchema = z.enum(CONNECTOR_PROVIDERS);

const REQUEST_HEADERS = [
  "content-type",
  "accept",
  "mcp-session-id",
  "mcp-protocol-version",
  "last-event-id",
];
const RESPONSE_HEADERS = ["content-type", "mcp-session-id"];
const READ_TOOLS_TTL_MS = 10 * 60_000;

const readToolCache = new Map<string, { names: Set<string>; expiresAt: number }>();

function copyHeaders(from: Headers, names: readonly string[]): Headers {
  const to = new Headers();
  for (const name of names) {
    const value = from.get(name);
    if (value !== null) to.set(name, value);
  }
  return to;
}

function textResponse(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

function signInMissing(label: string): Response {
  return textResponse(
    502,
    `${label} sign-in is missing or was revoked. Ask the user to reconnect ${label} in Eva; the next request picks it up, no restart needed.`,
  );
}

class Upstream {
  constructor(
    private readonly request: Request,
    readonly label: string,
    private readonly resolve: (rejected: string | null) => Promise<ConnectorUpstream | null>,
    public target: ConnectorUpstream,
  ) {}

  private fetchOnce(method: string, body: string | undefined): Promise<Response> {
    const headers = copyHeaders(this.request.headers, REQUEST_HEADERS);
    headers.set("authorization", `Bearer ${this.target.auth}`);
    return fetch(this.target.url, { method, headers, body });
  }

  async send(method: string, body: string | undefined): Promise<Response> {
    let response = await this.fetchOnce(method, body);
    if (response.status === 401) {
      const retry = await this.resolve(this.target.auth);
      if (retry && retry.auth !== this.target.auth) {
        this.target = retry;
        response = await this.fetchOnce(method, body);
      }
    }
    return response.status === 401 || response.status === 403
      ? signInMissing(this.label)
      : response;
  }

  async messages(body: string): Promise<RpcMessage[]> {
    const response = await this.send("POST", body);
    if (!response.ok) {
      throw new Error(`${this.label} answered ${response.status}`);
    }
    return parseUpstreamBody(
      response.headers.get("content-type") ?? "",
      await response.text(),
    );
  }

  async readToolNames(readTools: readonly string[]): Promise<Set<string>> {
    const cached = readToolCache.get(this.target.url);
    if (cached && cached.expiresAt > Date.now()) return cached.names;
    const names = new Set<string>();
    let cursor: string | undefined;
    let page = 0;
    do {
      page += 1;
      const [reply] = await this.messages(
        JSON.stringify({
          jsonrpc: "2.0",
          id: `eva-read-tools-${page}`,
          method: "tools/list",
          params: cursor ? { cursor } : {},
        }),
      );
      for (const tool of reply?.result?.tools ?? []) {
        if (isReadTool(tool, readTools)) names.add(tool.name);
      }
      cursor = reply?.result?.nextCursor;
    } while (cursor);
    readToolCache.set(this.target.url, {
      names,
      expiresAt: Date.now() + READ_TOOLS_TTL_MS,
    });
    return names;
  }
}

function passThrough(response: Response): Response {
  return new Response(response.body, {
    status: response.status,
    headers: copyHeaders(response.headers, RESPONSE_HEADERS),
  });
}

async function gated(
  upstream: Upstream,
  readTools: readonly string[],
  body: string,
): Promise<Response> {
  const { messages, batch } = parseRpcBody(body);
  const tools = messages.filter(
    (message) =>
      message.method === "tools/call" || message.method === "tools/list",
  );
  if (tools.length === 0) return passThrough(await upstream.send("POST", body));
  if (batch) {
    return textResponse(400, "Read-only connectors take one tool request at a time.");
  }
  const [message] = tools;
  if (message.method === "tools/call") {
    const name = message.params?.name ?? "";
    const allowed = await upstream.readToolNames(readTools);
    if (!allowed.has(name)) {
      return Response.json(
        blockedToolResult(message.id ?? 0, name, upstream.label),
      );
    }
    return passThrough(await upstream.send("POST", body));
  }
  const response = await upstream.send("POST", body);
  if (!response.ok) return passThrough(response);
  const replies = parseUpstreamBody(
    response.headers.get("content-type") ?? "",
    await response.text(),
  ).map((reply) => filterToolsList(reply, readTools));
  const sessionId = response.headers.get("mcp-session-id");
  return Response.json(replies.find((reply) => reply.id === message.id) ?? replies[0], {
    headers: sessionId ? { "mcp-session-id": sessionId } : {},
  });
}

async function handle(ctx: ActionCtx, request: Request): Promise<Response> {
  const provider = providerSchema.safeParse(
    new URL(request.url).pathname.slice(CONNECTOR_GATEWAY_PATH_PREFIX.length),
  );
  if (!provider.success) return textResponse(404, "Unknown connector");

  const token = extractBearerToken(request.headers.get("authorization"));
  const principal =
    token && isInternalToken(token)
      ? await authenticateMcpToken(ctx, token)
      : null;
  const repoId = principal?.scopedRepoId;
  if (!principal || !repoId) return textResponse(401, "Unauthorized");

  const label = CONNECTORS[provider.data].label;
  const resolve = (rejected: string | null) =>
    ctx.runAction(internal._connectors.resolve.resolveGatewayTarget, {
      clerkUserId: principal.clerkUserId,
      repoId,
      provider: provider.data,
      rejected,
    });
  const target = await resolve(null);
  if (!target) return signInMissing(label);
  const upstream = new Upstream(request, label, resolve, target);

  if (request.method !== "POST") {
    return passThrough(await upstream.send(request.method, undefined));
  }
  const body = await request.text();
  if (target.readTools === null) {
    return passThrough(await upstream.send("POST", body));
  }
  try {
    return await gated(upstream, target.readTools, body);
  } catch (error) {
    return textResponse(502, `${label} MCP error: ${String(error)}`);
  }
}

/**
 * POST and DELETE from sandbox tokens only (they carry the repo). Eva adds the
 * live provider token, refreshes it once on a provider 401, and for read-only
 * connectors hides write tools from `tools/list` and blocks them on
 * `tools/call`. A 401 that remains becomes a 502, because a 401 would make
 * the agent's MCP client start its own OAuth flow against Eva.
 */
export const connectorGateway = httpAction(handle);

/** No server-push stream: MCP clients treat 405 on GET as "not offered". */
export const connectorGatewayGet = httpAction(async () =>
  new Response(null, { status: 405, headers: { allow: "POST, DELETE" } }),
);
