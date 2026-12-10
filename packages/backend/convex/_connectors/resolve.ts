"use node";

import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { resolveAllEnvVars } from "../envVarResolver";
import { connectorProviderValidator } from "../validators";
import { pickConnectorToken, type PickedConnectorToken } from "./pick";
import {
  CONNECTOR_PROVIDERS,
  CONNECTORS,
  pickEnvToken,
  type ConnectorProvider,
} from "./providers";
import { resolveAccessToken } from "./oauth";
import type { ConnectionOwner } from "./tokens";
import {
  connectorMcpEntry,
  connectorUpstream,
  EVA_CONNECTOR_MCP_ENV,
  isConnectorEnabled,
  type ConnectorMcpEntry,
  type ConnectorUpstream,
  type RepoConnectorSetting,
} from "./launchEntry";

interface GatewayCaller {
  userId: Id<"users">;
  repoId: Id<"githubRepos">;
  teamId: Id<"teams"> | null;
  settings: RepoConnectorSetting[];
}

async function repoEnvVars(
  ctx: ActionCtx,
  repoId: Id<"githubRepos"> | null,
): Promise<Record<string, string>> {
  return repoId ? await resolveAllEnvVars(ctx, repoId) : {};
}

async function accessTokenOrNull(
  ctx: ActionCtx,
  owner: ConnectionOwner,
  provider: ConnectorProvider,
  rejected: string | null,
): Promise<string | null> {
  return await resolveAccessToken(ctx, owner, provider, rejected).catch(
    (error: Error): string | null => {
      const who = owner.kind === "team" ? `teamId=${owner.teamId}` : `userId=${owner.userId}`;
      console.warn(
        `[connectors] ${provider} token refresh failed ${who}: ${error.message}`,
      );
      return null;
    },
  );
}

interface TokenCaller {
  userId: Id<"users">;
  teamId: Id<"teams"> | null;
}

async function pickToken(
  ctx: ActionCtx,
  caller: TokenCaller,
  provider: ConnectorProvider,
  envVars: Promise<Record<string, string>>,
  rejected: string | null = null,
): Promise<PickedConnectorToken | null> {
  const { userId, teamId } = caller;
  const [ownToken, teamToken, vars] = await Promise.all([
    accessTokenOrNull(ctx, { kind: "user", userId }, provider, rejected),
    teamId
      ? accessTokenOrNull(ctx, { kind: "team", teamId }, provider, rejected)
      : null,
    envVars,
  ]);
  return pickConnectorToken(ownToken ?? teamToken, pickEnvToken(vars, provider));
}

/** Own sign-in, then the repo team's connection, then a team or repo env key. */
export async function resolveConnectorToken(
  ctx: ActionCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
  repoId: Id<"githubRepos"> | null,
): Promise<PickedConnectorToken | null> {
  const teamId = repoId
    ? (
        await ctx.runQuery(
          internal._connectors.repoSettings.getRepoConnectorSettings,
          { repoId },
        )
      ).teamId
    : null;
  return await pickToken(
    ctx,
    { userId, teamId },
    provider,
    repoEnvVars(ctx, repoId),
  );
}

/**
 * The live upstream URL and token for one connector request from a sandbox.
 * Called by the gateway route on every request, so an expired token is
 * refreshed here instead of dying inside the sandbox.
 */
export const resolveGatewayTarget = internalAction({
  args: {
    clerkUserId: v.string(),
    repoId: v.string(),
    provider: connectorProviderValidator,
    rejected: v.union(v.string(), v.null()),
  },
  returns: v.union(
    v.object({
      url: v.string(),
      auth: v.string(),
      readTools: v.union(v.array(v.string()), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args): Promise<ConnectorUpstream | null> => {
    const caller: GatewayCaller | null = await ctx.runQuery(
      internal._connectors.repoSettings.getGatewayCaller,
      { clerkUserId: args.clerkUserId, repoId: args.repoId },
    );
    if (!caller) return null;
    const token = await pickToken(
      ctx,
      caller,
      args.provider,
      repoEnvVars(ctx, caller.repoId),
      args.rejected,
    );
    return token
      ? connectorUpstream(args.provider, token, caller.settings)
      : null;
  },
});

/**
 * Env injected at sandbox launch: the repo's enabled connectors as one
 * `EVA_CONNECTOR_MCP` list pointing at Eva's gateway, plus the raw OAuth token
 * for CLI use where the connector has one (`LINEAR_API_KEY`, `FIGMA_API_KEY`).
 */
export async function resolveConnectorLaunchEnv(
  ctx: ActionCtx,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
  gateway: { baseUrl: string; auth: string },
): Promise<Record<string, string>> {
  const envVars = repoEnvVars(ctx, repoId);
  envVars.catch(() => undefined);
  const { settings, teamId } = await ctx.runQuery(
    internal._connectors.repoSettings.getRepoConnectorSettings,
    { repoId },
  );
  const enabled = CONNECTOR_PROVIDERS.filter((provider) =>
    isConnectorEnabled(provider, settings),
  );
  const picked = await Promise.all(
    enabled.map(async (provider) => ({
      provider,
      token: await pickToken(ctx, { userId, teamId }, provider, envVars),
    })),
  );
  const env: Record<string, string> = {};
  const entries: ConnectorMcpEntry[] = [];
  for (const { provider, token } of picked) {
    if (!token) continue;
    const apiKeyEnv = CONNECTORS[provider].apiKeyEnv;
    if (token.source === "oauth" && apiKeyEnv) env[apiKeyEnv] = token.token;
    const entry = connectorMcpEntry(provider, token, settings, gateway);
    if (entry) entries.push(entry);
  }
  if (entries.length > 0) env[EVA_CONNECTOR_MCP_ENV] = JSON.stringify(entries);
  return env;
}

export const resolveLaunchEnv = internalAction({
  args: {
    userId: v.id("users"),
    repoId: v.id("githubRepos"),
    gateway: v.object({ baseUrl: v.string(), auth: v.string() }),
  },
  returns: v.record(v.string(), v.string()),
  handler: async (ctx, args) =>
    await resolveConnectorLaunchEnv(ctx, args.userId, args.repoId, args.gateway),
});
