import {
  authenticateClerkBearer,
  base64UrlToBytes,
  readEnvUrl,
} from "@vvedantb/server";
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

export function authenticateMcpToken(
  ctx: Pick<ActionCtx, "runAction">,
  token: string,
): Promise<McpPrincipal | null> {
  const verifyNode = (value: string) =>
    ctx.runAction(internal.mcp.nodeActions.verifyAccessToken, { token: value });
  if (isInternalToken(token)) return verifyNode(token);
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
