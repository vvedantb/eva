import { bytesToBase64Url, randomToken, requiredEnv } from "@vvedantb/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { findTeamEnvVarDoc } from "./_envVars/documentStore";
import {
  authAction,
  authMutation,
  authQuery,
  getRepoWithAccess,
} from "./functions";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "./validators";
import {
  isConnectorEnabled,
  isConnectorReadOnly,
} from "./_connectors/launchEntry";
import {
  CONNECTORS,
  CONNECTOR_PROVIDERS,
  connectorRedirectUri,
  isOAuthConfigured,
  normalizeConnectorScope,
  readOAuthClient,
  type ConnectorProvider,
} from "./_connectors/providers";
import {
  findSharedConnection,
  OAUTH_STATE_TTL_MS,
} from "./_connectors/tokens";
import { SMALL_SET_LIMIT } from "./_shared/readLimits";

const STATE_PATH_PREFIX = "/settings";

const statusValidator = v.object({
  provider: connectorProviderValidator,
  label: v.string(),
  oauthConfigured: v.boolean(),
  source: v.union(
    v.literal("oauth"),
    v.literal("team"),
    v.literal("env"),
    v.literal("none"),
  ),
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
  const keys: readonly string[] = CONNECTORS[provider].envKeys;
  if (keys.length === 0) return null;
  const memberships = await ctx.db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(SMALL_SET_LIMIT);
  for (const membership of memberships) {
    const doc = await findTeamEnvVarDoc(ctx.db, membership.teamId);
    const hit = doc?.vars.find((entry) => keys.includes(entry.key));
    if (!hit) continue;
    const team = await ctx.db.get(membership.teamId);
    return { key: hit.key, teamName: team?.name ?? "Team" };
  }
  return null;
}

async function connectorStatus(
  ctx: QueryCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
) {
  const row = await ctx.db
    .query("connectedAccounts")
    .withIndex("by_user_and_provider", (q) =>
      q.eq("userId", userId).eq("provider", provider),
    )
    .first();
  const team = row ? null : await findSharedConnection(ctx.db, userId, provider);
  const env =
    row || team ? null : await envFallbackForUser(ctx, userId, provider);
  const source = row
    ? ("oauth" as const)
    : team
      ? ("team" as const)
      : env
        ? ("env" as const)
        : ("none" as const);
  return {
    provider,
    label: CONNECTORS[provider].label,
    oauthConfigured: isOAuthConfigured(provider),
    source,
    workspaceName: row?.workspaceName ?? null,
    accountLabel: row?.accountLabel ?? team?.accountLabel ?? null,
    actor: row?.actor ?? null,
    shared: row?.shared === true,
    envKey: env?.key ?? null,
    envTeamName: env?.teamName ?? null,
  };
}

/**
 * Per-provider connection status for Settings → Connections. Never returns
 * token material — only whether OAuth or a team env key is available.
 */
export const listStatuses = authQuery({
  args: {},
  returns: v.array(statusValidator),
  handler: async (ctx) =>
    await Promise.all(
      CONNECTOR_PROVIDERS.map((provider) =>
        connectorStatus(ctx, ctx.userId, provider),
      ),
    ),
});

const repoConnectorValidator = v.object({
  status: statusValidator,
  enabled: v.boolean(),
  writes: v.union(v.literal("allowed"), v.literal("optIn"), v.literal("never")),
  readOnly: v.boolean(),
  scope: v.union(v.string(), v.null()),
  scopeField: v.union(
    v.object({ label: v.string(), placeholder: v.string() }),
    v.null(),
  ),
});

/** The repo's connector choices next to the caller's connection status. */
export const listRepoConnectors = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(repoConnectorValidator),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const settings = repo.connectors ?? [];
    return await Promise.all(
      CONNECTOR_PROVIDERS.map(async (provider) => {
        const spec = CONNECTORS[provider];
        return {
          status: await connectorStatus(ctx, ctx.userId, provider),
          enabled: isConnectorEnabled(provider, settings),
          writes: spec.writes.kind,
          readOnly: isConnectorReadOnly(provider, settings),
          scope:
            settings.find((setting) => setting.provider === provider)?.scope ??
            null,
          scopeField: spec.scope
            ? { label: spec.scope.label, placeholder: spec.scope.placeholder }
            : null,
        };
      }),
    );
  },
});

/** Turns a connector on or off for one app, and sets its writes and scope. */
export const setRepoConnector = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    provider: connectorProviderValidator,
    enabled: v.optional(v.boolean()),
    allowWrites: v.optional(v.boolean()),
    scope: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const settings = repo.connectors ?? [];
    const current = settings.find(
      (setting) => setting.provider === args.provider,
    );
    if (
      args.allowWrites !== undefined &&
      CONNECTORS[args.provider].writes.kind !== "optIn"
    ) {
      throw new Error(
        `${CONNECTORS[args.provider].label} writes cannot be changed`,
      );
    }
    const scope =
      args.scope === undefined
        ? current?.scope
        : (normalizeConnectorScope(args.provider, args.scope) ?? undefined);
    const next = {
      provider: args.provider,
      enabled:
        args.enabled ??
        current?.enabled ??
        CONNECTORS[args.provider].defaultEnabled,
      allowWrites: args.allowWrites ?? current?.allowWrites,
      scope,
    };
    await ctx.db.patch(args.repoId, {
      connectors: [
        ...settings.filter((setting) => setting.provider !== args.provider),
        next,
      ],
    });
    return null;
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
    const spec = CONNECTORS[args.provider];
    const { clientId } = readOAuthClient(args.provider);
    requiredEnv("CONVEX_SITE_URL");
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
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: connectorRedirectUri(),
      response_type: "code",
      state: nonce,
      scope: spec.scopes,
      code_challenge: challenge,
      code_challenge_method: "S256",
      ...spec.extraParams,
    });
    if (args.provider === "linear") {
      params.set("actor", actor);
    }
    return `${spec.authorizeUrl}?${params.toString()}`;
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
