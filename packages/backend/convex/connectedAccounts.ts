import { bytesToBase64Url, randomToken, requiredEnv } from "@vvedantb/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { findTeamEnvVarDoc } from "./_envVars/documentStore";
import { authAction, authMutation, authQuery } from "./functions";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "./validators";
import {
  CONNECTOR_ENV_KEYS,
  CONNECTOR_LABEL,
  CONNECTOR_PROVIDERS,
  authorizeUrl,
  isOAuthConfigured,
  oauthScopes,
  readOAuthClient,
  type ConnectorProvider,
} from "./_connectors/providers";
import { OAUTH_STATE_TTL_MS } from "./_connectors/tokens";
import { SMALL_SET_LIMIT } from "./_shared/readLimits";

const STATE_PATH_PREFIX = "/settings";

const statusValidator = v.object({
  provider: connectorProviderValidator,
  label: v.string(),
  oauthConfigured: v.boolean(),
  source: v.union(v.literal("oauth"), v.literal("env"), v.literal("none")),
  workspaceName: v.union(v.string(), v.null()),
  accountLabel: v.union(v.string(), v.null()),
  actor: v.union(connectorActorValidator, v.null()),
  shared: v.boolean(),
  envKey: v.union(v.string(), v.null()),
  envTeamName: v.union(v.string(), v.null()),
});

function safeReturnPath(path: string | undefined): string {
  if (!path || !path.startsWith(STATE_PATH_PREFIX) || path.includes("//")) {
    return "/settings/connections";
  }
  return path;
}

async function createPkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32, "base64url");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  return { verifier, challenge: bytesToBase64Url(new Uint8Array(digest)) };
}

async function envFallbackForUser(
  ctx: QueryCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
): Promise<{ key: string; teamName: string } | null> {
  const memberships = await ctx.db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(SMALL_SET_LIMIT);
  const keys = CONNECTOR_ENV_KEYS[provider];
  for (const membership of memberships) {
    const doc = await findTeamEnvVarDoc(ctx.db, membership.teamId);
    const hit = doc?.vars.find((entry) => keys.includes(entry.key));
    if (!hit) continue;
    const team = await ctx.db.get(membership.teamId);
    return { key: hit.key, teamName: team?.name ?? "Team" };
  }
  return null;
}

/**
 * Per-provider connection status for Settings → Connections. Never returns
 * token material — only whether OAuth or a team env key is available.
 */
export const listStatuses = authQuery({
  args: {},
  returns: v.array(statusValidator),
  handler: async (ctx) => {
    const statuses = [];
    for (const provider of CONNECTOR_PROVIDERS) {
      const row = await ctx.db
        .query("connectedAccounts")
        .withIndex("by_user_and_provider", (q) =>
          q.eq("userId", ctx.userId).eq("provider", provider),
        )
        .first();
      const env = await envFallbackForUser(ctx, ctx.userId, provider);
      const source = row
        ? ("oauth" as const)
        : env
          ? ("env" as const)
          : ("none" as const);
      statuses.push({
        provider,
        label: CONNECTOR_LABEL[provider],
        oauthConfigured: isOAuthConfigured(provider),
        source,
        workspaceName: row?.workspaceName ?? null,
        accountLabel: row?.accountLabel ?? null,
        actor: row?.actor ?? null,
        shared: row?.shared === true,
        envKey: env?.key ?? null,
        envTeamName: env?.teamName ?? null,
      });
    }
    return statuses;
  },
});

export const startOAuth = authMutation({
  args: {
    provider: connectorProviderValidator,
    actor: v.optional(connectorActorValidator),
    returnPath: v.optional(v.string()),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    const { clientId } = readOAuthClient(args.provider);
    const siteUrl = requiredEnv("CONVEX_SITE_URL");
    const actor = args.actor ?? "user";
    const { verifier, challenge } = await createPkce();
    const nonce = crypto.randomUUID();
    await ctx.db.insert("connectorOauthStates", {
      nonce,
      userId: ctx.userId,
      provider: args.provider,
      actor,
      returnPath: safeReturnPath(args.returnPath),
      codeVerifier: verifier,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });
    const redirectUri = `${siteUrl.replace(/\/$/, "")}/api/connectors/oauth/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      state: nonce,
      scope: oauthScopes(args.provider),
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    if (args.provider === "linear") {
      params.set("actor", actor);
    }
    return `${authorizeUrl(args.provider)}?${params.toString()}`;
  },
});

export const disconnect = authAction({
  args: { provider: connectorProviderValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.runAction(internal._connectors.oauth.revokeAndDelete, {
      userId: ctx.userId,
      provider: args.provider,
    });
    return null;
  },
});

export const setShared = authMutation({
  args: {
    provider: connectorProviderValidator,
    shared: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("connectedAccounts")
      .withIndex("by_user_and_provider", (q) =>
        q.eq("userId", ctx.userId).eq("provider", args.provider),
      )
      .first();
    if (!row) throw new Error("Not connected");
    await ctx.db.patch(row._id, { shared: args.shared, updatedAt: Date.now() });
    return null;
  },
});
