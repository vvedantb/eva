"use node";

import { errorMessage, requiredEnv } from "@vvedantb/server";
import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { importJWK, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { SANDBOX_JWT_ISSUER } from "./sandboxAuthConfig";
import {
  EVA_MCP_CLAIM,
  EVA_READ_ONLY_GIT_CLAIM,
} from "./_auth/sandboxIdentity";

const sandboxPrivateJwkSchema = z
  .object({ kid: z.string().optional() })
  .passthrough();

/**
 * `vm`: the daemon's CONVEX_TOKEN (24h, no claim). `mcp`: the MCP `runAsUser`
 * token (15 minutes) marked with EVA_MCP_CLAIM, so the backend can tell the two apart
 * (`_auth/sandboxIdentity.ts`). Only MCP is marked, so in-flight VM tokens keep
 * their meaning.
 */
export type SandboxJwtPurpose = "vm" | "mcp";

/**
 * Signs the ES256 sandbox-user JWT that Convex auth accepts (see
 * auth.config.ts). The issuer matches the verifier's SANDBOX_JWT_ISSUER.
 */
export async function signSandboxUserJwt(
  clerkId: string,
  purpose: SandboxJwtPurpose,
  readOnlyGit = false,
  renewable = false,
): Promise<string> {
  const privateKeyJwk = sandboxPrivateJwkSchema.parse(
    JSON.parse(requiredEnv("SANDBOX_JWT_PRIVATE_KEY")),
  );
  const kid = privateKeyJwk.kid ?? "sandbox-1";
  const key = await importJWK(privateKeyJwk, "ES256");
  const claims = {
    sub: clerkId,
    ...(purpose === "mcp" ? { [EVA_MCP_CLAIM]: true } : {}),
    ...(readOnlyGit ? { [EVA_READ_ONLY_GIT_CLAIM]: true } : {}),
  };
  return await new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", kid })
    .setIssuer(SANDBOX_JWT_ISSUER)
    .setAudience("convex")
    .setExpirationTime(purpose === "mcp" || renewable ? "15m" : "24h")
    .setIssuedAt()
    .sign(key);
}

/**
 * Mints BOTH sandbox-launch tokens in a single node action: the ES256 sandbox
 * auth token and the HS256 MCP-internal token. Previously these were minted via
 * three separate `runAction` hops across two "use node" isolates (signSandboxToken
 * + mintSandboxMcpToken → mintInternalToken), which cold-started Node twice and
 * added ~3s of launch latency. Signing both here — after one clerkId lookup —
 * collapses that to a single node cold start and one round-trip.
 *
 * The MCP token is best-effort: if MCP is disabled or the secret is missing, it
 * returns null and the launch proceeds without MCP (matching the prior caller's
 * catch). The sandbox token is required — a failure to sign it throws.
 */
export const mintSandboxSessionTokens = internalAction({
  args: {
    userId: v.id("users"),
    repoId: v.id("githubRepos"),
    enableMcp: v.boolean(),
    session: v.optional(v.object({ sandboxId: v.string(), attempt: v.number() })),
    entityId: v.optional(v.string()),
    entityKind: v.optional(v.literal("session")),
    chatId: v.optional(v.string()),
    readOnlyGit: v.optional(v.boolean()),
  },
  returns: v.object({
    sandboxToken: v.string(),
    renewal: v.optional(v.string()),
    mcpToken: v.union(
      v.object({ token: v.string(), expiresIn: v.number() }),
      v.null(),
    ),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    sandboxToken: string;
    renewal?: string;
    mcpToken: { token: string; expiresIn: number } | null;
  }> => {
    const clerkId = await ctx.runQuery(internal.auth.getUserClerkId, {
      userId: args.userId,
    });
    if (!clerkId) {
      throw new Error("User has no clerkId");
    }

    const sandboxToken = await signSandboxUserJwt(
      clerkId,
      "vm",
      args.readOnlyGit === true,
      Boolean(args.session && args.entityId),
    );
    let renewal: string | undefined;
    if (args.session && args.entityId) {
      const key = await importJWK(sandboxPrivateJwkSchema.parse(
        JSON.parse(requiredEnv("SANDBOX_JWT_PRIVATE_KEY")),
      ), "ES256");
      renewal = await new SignJWT({
        ...args.session, repoId: args.repoId, sessionId: args.entityId,
        readOnlyGit: args.readOnlyGit === true,
      })
        .setSubject(clerkId)
        .setProtectedHeader({ alg: "ES256" })
        .setIssuer(SANDBOX_JWT_ISSUER)
        .setAudience("eva-vm-renewal")
        .setIssuedAt()
        .setExpirationTime("24h")
        .sign(key);
    }

    let mcpToken: { token: string; expiresIn: number } | null = null;
    if (args.enableMcp) {
      try {
        const internalSecret = process.env.MCP_INTERNAL_SECRET;
        if (internalSecret) {
          const secret = new TextEncoder().encode(internalSecret);
          const expiresIn = 28800;
          const token = await new SignJWT({
            sub: clerkId,
            iss: "eva",
            aud: "mcp-internal",
            session: args.session,
            repoId: String(args.repoId),
            ...(args.entityId !== undefined ? { entityId: args.entityId } : {}),
            ...(args.entityKind !== undefined
              ? { entityKind: args.entityKind }
              : {}),
            ...(args.chatId !== undefined ? { chatId: args.chatId } : {}),
          })
            .setProtectedHeader({ alg: "HS256" })
            .setExpirationTime(`${expiresIn}s`)
            .setIssuedAt()
            .sign(secret);
          mcpToken = { token, expiresIn };
        }
      } catch (error) {
        console.warn(
          `[mcp] Continuing without MCP token: ${errorMessage(error)}`,
        );
      }
    }

    return { sandboxToken, mcpToken, renewal };
  },
});

const renewalClaims = z.object({
  sub: z.string(),
  sessionId: z.string(),
  sandboxId: z.string(),
  repoId: z.string(),
  attempt: z.number(),
  readOnlyGit: z.boolean(),
  exp: z.number(),
});

/** Only the signed launch identity and original permissions may be renewed. */
export const renewVm = action({
  args: { renewal: v.string() },
  returns: v.string(),
  handler: async (ctx, { renewal }): Promise<string> => {
    const jwk = sandboxPrivateJwkSchema.parse(JSON.parse(requiredEnv("SANDBOX_JWT_PRIVATE_KEY")));
    const publicJwk = { ...jwk };
    delete publicJwk.d;
    const { payload } = await jwtVerify(renewal, await importJWK(publicJwk, "ES256"), {
      algorithms: ["ES256"], issuer: SANDBOX_JWT_ISSUER, audience: "eva-vm-renewal",
    });
    const claims = renewalClaims.parse(payload);
    const allowed = await ctx.runQuery(internal.sandboxGitCredentials.activeSessionAccess, {
      sessionId: claims.sessionId, sandboxId: claims.sandboxId, repoId: claims.repoId,
      attempt: claims.attempt, clerkId: claims.sub,
    });
    if (!allowed) throw new Error("Sandbox session has ended");
    return signSandboxUserJwt(claims.sub, "vm", claims.readOnlyGit, true);
  },
});
