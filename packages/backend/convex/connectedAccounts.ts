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
  getTeamMembership,
  requireTeamOwner,
} from "./functions";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "./validators";
import {
  appConnectorSettings,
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
  safeConnectorReturnPath,
  type ConnectorProvider,
} from "./_connectors/providers";
import { findConnection, OAUTH_STATE_TTL_MS } from "./_connectors/tokens";
import { repoConnectorSettings } from "./_connectors/repoSettings";
import { SMALL_SET_LIMIT } from "./_shared/readLimits";
import { resolveDisplayName } from "./teams";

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
  envKey: v.union(v.string(), v.null()),
  teamName: v.union(v.string(), v.null()),
  needsReconnect: v.boolean(),
});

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
  const spec = CONNECTORS[provider];
  if (!spec.mcpAcceptsEnvKey) return null;
  const keys: readonly string[] = spec.envKeys;
  const memberships = await ctx.db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(SMALL_SET_LIMIT);
  for (const membership of memberships) {
    const doc = await findTeamEnvVarDoc(ctx.db, membership.teamId);
    const hit = doc?.vars.find((entry) => keys.includes(entry.key));
    if (!hit) continue;
    const team = await ctx.db.get(membership.teamId);
    return {
      key: hit.key,
      teamName: team ? await resolveDisplayName(ctx, team, userId) : "Team",
    };
  }
  return null;
}

async function connectorStatus(
  ctx: QueryCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
  teamId: Id<"teams"> | null,
) {
  const own = await findConnection(ctx.db, { kind: "user", userId }, provider);
  const team =
    own || !teamId
      ? null
      : await findConnection(ctx.db, { kind: "team", teamId }, provider);
  const env =
    own || team ? null : await envFallbackForUser(ctx, userId, provider);
  const row = own ?? team;
  const repoTeam = team && teamId ? await ctx.db.get(teamId) : null;
  const teamName = team
    ? repoTeam
      ? await resolveDisplayName(ctx, repoTeam, userId)
      : "Team"
    : (env?.teamName ?? null);
  return {
    provider,
    label: CONNECTORS[provider].label,
    oauthConfigured: isOAuthConfigured(provider),
    source: own
      ? ("oauth" as const)
      : team
        ? ("team" as const)
        : env
          ? ("env" as const)
          : ("none" as const),
    workspaceName: row?.workspaceName ?? null,
    accountLabel: row?.accountLabel ?? null,
    actor: row?.actor ?? null,
    envKey: env?.key ?? null,
    teamName,
    needsReconnect: row?.status === "needsReconnect",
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
        connectorStatus(ctx, ctx.userId, provider, null),
      ),
    ),
});

const writesValidator = v.union(
  v.literal("allowed"),
  v.literal("optIn"),
  v.literal("never"),
);

const teamConnectorUseValidator = v.object({
  provider: connectorProviderValidator,
  label: v.string(),
  enabled: v.boolean(),
  writes: writesValidator,
  readOnly: v.boolean(),
});

const repoConnectorValidator = v.object({
  status: statusValidator,
  enabled: v.boolean(),
  writes: writesValidator,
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
    const settings = await repoConnectorSettings(ctx, repo);
    return await Promise.all(
      CONNECTOR_PROVIDERS.map(async (provider) => {
        const spec = CONNECTORS[provider];
        return {
          status: await connectorStatus(
            ctx,
            ctx.userId,
            provider,
            repo.teamId ?? null,
          ),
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

/** Sets which project of a connector one app uses (Sentry project, Vercel project, ...). */
export const setRepoConnectorScope = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    provider: connectorProviderValidator,
    scope: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const scope = normalizeConnectorScope(args.provider, args.scope) ?? undefined;
    await ctx.db.patch(args.repoId, {
      connectors: [
        ...(repo.connectors ?? []).filter(
          (setting) => setting.provider !== args.provider,
        ),
        { provider: args.provider, scope },
      ],
    });
    return null;
  },
});

const TEAM_OWNER_ONLY = "Only team owners can manage team connections";

/** Turns a connector on or off for all the team's apps, and sets whether it may write. */
export const setTeamConnector = authMutation({
  args: {
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
    enabled: v.optional(v.boolean()),
    allowWrites: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireTeamOwner(ctx.db, args.teamId, ctx.userId, TEAM_OWNER_ONLY);
    const spec = CONNECTORS[args.provider];
    if (args.allowWrites !== undefined && spec.writes.kind !== "optIn") {
      throw new Error(`${spec.label} writes cannot be changed`);
    }
    const team = await ctx.db.get(args.teamId);
    if (!team) throw new Error("Team not found");
    const settings = team.connectors ?? [];
    const current = settings.find(
      (setting) => setting.provider === args.provider,
    );
    await ctx.db.patch(args.teamId, {
      connectors: [
        ...settings.filter((setting) => setting.provider !== args.provider),
        {
          provider: args.provider,
          enabled: args.enabled ?? current?.enabled ?? spec.defaultEnabled,
          allowWrites: args.allowWrites ?? current?.allowWrites,
        },
      ],
    });
    return null;
  },
});


/** Starts a sign-in for the caller, or for `teamId` when a team owner connects the team. */
export const startOAuth = authMutation({
  args: {
    provider: connectorProviderValidator,
    returnPath: v.optional(v.string()),
    teamId: v.optional(v.id("teams")),
  },
  returns: v.string(),
  handler: async (ctx, args) => {
    if (args.teamId) {
      await requireTeamOwner(ctx.db, args.teamId, ctx.userId, TEAM_OWNER_ONLY);
    }
    const { oauth, clientId } = readOAuthClient(args.provider);
    requiredEnv("CONVEX_SITE_URL");
    const { verifier, challenge } = await createPkce();
    const nonce = crypto.randomUUID();
    await ctx.db.insert("connectorOauthStates", {
      nonce,
      userId: ctx.userId,
      provider: args.provider,
      actor: "user",
      returnPath: safeConnectorReturnPath(args.returnPath),
      teamId: args.teamId,
      codeVerifier: verifier,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: connectorRedirectUri(),
      response_type: "code",
      state: nonce,
      scope: oauth.scopes,
      code_challenge: challenge,
      code_challenge_method: "S256",
      ...oauth.extraParams,
    });
    return `${oauth.authorizeUrl}?${params.toString()}`;
  },
});

export const disconnect = authAction({
  args: {
    provider: connectorProviderValidator,
    teamId: v.optional(v.id("teams")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { teamId } = args;
    if (
      teamId &&
      !(await ctx.runQuery(internal._connectors.tokens.isTeamOwner, {
        teamId,
        userId: ctx.userId,
      }))
    ) {
      throw new Error(TEAM_OWNER_ONLY);
    }
    await ctx.runAction(internal._connectors.oauth.revokeAndDelete, {
      owner: teamId
        ? { kind: "team", teamId }
        : { kind: "user", userId: ctx.userId },
      provider: args.provider,
    });
    return null;
  },
});

/** A team's connections, for its Connections tab. Owners manage them; members see them. */
export const listTeamConnections = authQuery({
  args: { teamId: v.id("teams") },
  returns: v.union(
    v.object({
      canManage: v.boolean(),
      statuses: v.array(statusValidator),
      apps: v.array(teamConnectorUseValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const [team, membership] = await Promise.all([
      ctx.db.get(args.teamId),
      getTeamMembership(ctx.db, args.teamId, ctx.userId),
    ]);
    if (!team || !membership) return null;
    const teamName = await resolveDisplayName(ctx, team, ctx.userId);
    const statuses = await Promise.all(
      CONNECTOR_PROVIDERS.map(async (provider) => {
        const row = await findConnection(
          ctx.db,
          { kind: "team", teamId: args.teamId },
          provider,
        );
        return {
          provider,
          label: CONNECTORS[provider].label,
          oauthConfigured: isOAuthConfigured(provider),
          source: row ? ("oauth" as const) : ("none" as const),
          workspaceName: row?.workspaceName ?? null,
          accountLabel: row?.accountLabel ?? null,
          actor: row?.actor ?? null,
          envKey: null,
          teamName,
          needsReconnect: row?.status === "needsReconnect",
        };
      }),
    );
    const settings = appConnectorSettings(team.connectors ?? [], []);
    const apps = CONNECTOR_PROVIDERS.map((provider) => ({
      provider,
      label: CONNECTORS[provider].label,
      enabled: isConnectorEnabled(provider, settings),
      writes: CONNECTORS[provider].writes.kind,
      readOnly: isConnectorReadOnly(provider, settings),
    }));
    return { canManage: membership.role === "owner", statuses, apps };
  },
});
