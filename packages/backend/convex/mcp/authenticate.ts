import {
  authenticateClerkBearer,
  base64UrlToBytes,
  readEnvUrl,
} from "@vvedantb/server";
import { jwtVerify } from "jose";
import { z } from "zod";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";

export const clerkIssuer = {
  name: "CLERK_JWT_ISSUER_DOMAIN",
  fallback: "CLERK_FRONTEND_API_URL",
  fallbackMode: "prefer-primary" as const,
};

export type McpPrincipal = {
  clerkUserId: string;
  scopedRepoId?: string;
  entityId?: string;
  entityKind?: "session";
  chatId?: string;
};

const MCP_INTERNAL_AUDIENCE = "mcp-internal";

const audiencePayload = z.object({
  aud: z.union([z.string(), z.array(z.string())]),
});

export function isInternalToken(token: string): boolean {
  const segment = token.split(".")[1];
  if (segment === undefined) return false;
  try {
    const payload = new TextDecoder().decode(base64UrlToBytes(segment));
    const parsed = audiencePayload.safeParse(JSON.parse(payload));
    if (!parsed.success) return false;
    const { aud } = parsed.data;
    return typeof aud === "string"
      ? aud === MCP_INTERNAL_AUDIENCE
      : aud.includes(MCP_INTERNAL_AUDIENCE);
  } catch {
    return false;
  }
}

const internalTokenClaims = z.object({
  sub: z.string(),
  iss: z.literal("eva"),
  aud: z.literal("mcp-internal"),
  session: z.object({ sandboxId: z.string(), attempt: z.number() }).optional(),
  repoId: z.string(),
  entityId: z.string().optional(),
  entityKind: z.literal("session").optional(),
  chatId: z.string().optional(),
});

export async function verifyInternalToken(token: string) {
  const internalSecret = process.env.MCP_INTERNAL_SECRET;
  if (!internalSecret) return null;
  try {
    const secret = new TextEncoder().encode(internalSecret);
    const { payload } = await jwtVerify(token, secret);
    const claims = internalTokenClaims.safeParse(payload);
    if (!claims.success) {
      console.error("[MCP][verifyInternalToken] internal token payload invalid");
      return null;
    }
    return {
      clerkUserId: claims.data.sub,
      scopedRepoId: claims.data.repoId,
      session: claims.data.session,
      ...(claims.data.entityId !== undefined
        ? { entityId: claims.data.entityId }
        : {}),
      ...(claims.data.entityKind !== undefined
        ? { entityKind: claims.data.entityKind }
        : {}),
      ...(claims.data.chatId !== undefined
        ? { chatId: claims.data.chatId }
        : {}),
    };
  } catch {
    return null;
  }
}

/** Checks on every request that the token's sandbox session is still open. */
export async function sandboxPrincipal(
  ctx: Pick<ActionCtx, "runQuery">,
  {
    session,
    ...identity
  }: NonNullable<Awaited<ReturnType<typeof verifyInternalToken>>>,
): Promise<McpPrincipal | null> {
  if (!session) return identity;
  if (!identity.entityId || identity.entityKind !== "session") return null;
  const allowed = await ctx.runQuery(
    internal.sandboxGitCredentials.activeSessionAccess,
    {
      ...session,
      sessionId: identity.entityId,
      repoId: identity.scopedRepoId,
      clerkId: identity.clerkUserId,
    },
  );
  return allowed ? identity : null;
}

/**
 * Checks a sandbox token in the HTTP action, with no Node action. One that
 * fails gets the full check in Node, whose base64 decoder is more lenient.
 */
export async function authenticateMcpToken(
  ctx: Pick<ActionCtx, "runAction" | "runQuery">,
  token: string,
): Promise<McpPrincipal | null> {
  const verifyNode = (value: string) =>
    ctx.runAction(internal.mcp.nodeActions.verifyAccessToken, { token: value });
  if (isInternalToken(token)) {
    const sandbox = await verifyInternalToken(token);
    return sandbox ? sandboxPrincipal(ctx, sandbox) : verifyNode(token);
  }
  return authenticateClerkBearer({
    token,
    issuer: readEnvUrl(clerkIssuer),
    verifyFallback: verifyNode,
    onReject: (r) =>
      console.error("[MCP][authenticateClerkBearer] rejected:", r.kind),
    onError: (e) =>
      console.error(
        "[MCP][authenticateClerkBearer] threw:",
        e instanceof Error ? e.message : e,
      ),
  });
}
