import { extractBearerToken } from "@vvedantb/server";
import { z } from "zod";
import { internal } from "../_generated/api";
import { httpAction, type ActionCtx } from "../_generated/server";
import { authenticateMcpToken, isInternalToken } from "../mcp/authenticate";
import { CONNECTOR_GATEWAY_PATH_PREFIX } from "./launchEntry";
import { CONNECTOR_PROVIDERS, CONNECTORS } from "./providers";

const providerSchema = z.enum(CONNECTOR_PROVIDERS);

/** MCP streamable-HTTP headers passed through in each direction. */
const REQUEST_HEADERS = [
  "content-type",
  "accept",
  "mcp-session-id",
  "mcp-protocol-version",
  "last-event-id",
];
const RESPONSE_HEADERS = ["content-type", "mcp-session-id"];

type Target = { url: string; auth: string };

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

function forward(
  request: Request,
  body: string | undefined,
  target: Target,
): Promise<Response> {
  const headers = copyHeaders(request.headers, REQUEST_HEADERS);
  headers.set("authorization", `Bearer ${target.auth}`);
  return fetch(target.url, { method: request.method, headers, body });
}

async function handle(ctx: ActionCtx, request: Request): Promise<Response> {
  const provider = providerSchema.safeParse(
    new URL(request.url).pathname.slice(CONNECTOR_GATEWAY_PATH_PREFIX.length),
  );
  if (!provider.success) return textResponse(404, "Unknown connector");

  // Only sandbox tokens: they carry the repo whose connector settings apply.
  const token = extractBearerToken(request.headers.get("authorization"));
  const principal =
    token && isInternalToken(token)
      ? await authenticateMcpToken(ctx, token)
      : null;
  if (!principal?.scopedRepoId) return textResponse(401, "Unauthorized");
  const caller = { clerkUserId: principal.clerkUserId, repoId: principal.scopedRepoId };

  const resolve = (rejected: string | null) =>
    ctx.runAction(internal._connectors.resolve.resolveGatewayTarget, {
      ...caller,
      provider: provider.data,
      rejected,
    });
  const label = CONNECTORS[provider.data].label;
  const body = request.method === "POST" ? await request.text() : undefined;

  let target = await resolve(null);
  if (!target) return signInMissing(label);
  let upstream = await forward(request, body, target);
  if (upstream.status === 401) {
    // The provider revoked the token before its stored expiry: refresh once.
    const retry = await resolve(target.auth);
    if (!retry) return signInMissing(label);
    if (retry.auth !== target.auth) {
      target = retry;
      upstream = await forward(request, body, target);
    }
  }
  // A 401 here would make the agent's MCP client start its own OAuth flow
  // against Eva. The fix is a reconnect in Eva, so say that instead.
  if (upstream.status === 401 || upstream.status === 403) {
    return signInMissing(label);
  }
  return new Response(upstream.body, {
    status: upstream.status,
    headers: copyHeaders(upstream.headers, RESPONSE_HEADERS),
  });
}

function signInMissing(label: string): Response {
  return textResponse(
    502,
    `${label} sign-in is missing or was revoked. Ask the user to reconnect ${label} in Eva; the next request picks it up, no restart needed.`,
  );
}

/** POST and DELETE: the MCP calls a connector needs. */
export const connectorGateway = httpAction(handle);

/** No server-push stream: MCP clients treat 405 on GET as "not offered". */
export const connectorGatewayGet = httpAction(async () =>
  new Response(null, { status: 405, headers: { allow: "POST, DELETE" } }),
);
