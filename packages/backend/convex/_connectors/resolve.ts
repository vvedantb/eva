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
  pickEnvToken,
  type ConnectorProvider,
} from "./providers";
import { resolveAccessToken } from "./oauth";
import {
  connectorMcpEntry,
  connectorUpstream,
  EVA_CONNECTOR_MCP_ENV,
  type ConnectorUpstream,
  type AppConnectorSetting,
} from "./launchEntry";

interface GatewayCaller {
  userId: Id<"users">;
  repoId: Id<"githubRepos">;
  teamId: Id<"teams"> | null;
  settings: AppConnectorSetting[];
}

async function repoEnvVars(
  ctx: ActionCtx,
  repoId: Id<"githubRepos"> | null,
): Promise<Record<string, string>> {
  return repoId ? await resolveAllEnvVars(ctx, repoId) : {};
}

async function accessTokenOrNull(
  ctx: ActionCtx,
  teamId: Id<"teams">,
  provider: ConnectorProvider,
  rejected: string | null,
): Promise<string | null> {
  return await resolveAccessToken(ctx, teamId, provider, rejected).catch(
    (error: Error): string | null => {
      console.warn(
        `[connectors] ${provider} token refresh failed teamId=${teamId}: ${error.message}`,
      );
      return null;
    },
  );
}

async function pickToken(
  ctx: ActionCtx,
  teamId: Id<"teams"> | null,
  provider: ConnectorProvider,
  envVars: Promise<Record<string, string>>,
  rejected: string | null = null,
): Promise<PickedConnectorToken | null> {
  const [teamToken, vars] = await Promise.all([
    teamId ? accessTokenOrNull(ctx, teamId, provider, rejected) : null,
    envVars,
  ]);
  return pickConnectorToken(teamToken, pickEnvToken(vars, provider));
}

/** The repo team's connection, then a team or repo env key. */
export async function resolveConnectorToken(
  ctx: ActionCtx,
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
  return await pickToken(ctx, teamId, provider, repoEnvVars(ctx, repoId));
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
      caller.teamId,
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
 * `EVA_CONNECTOR_MCP` list pointing at Eva's gateway. OAuth tokens never enter
 * the sandbox: they expire while the agent process keeps running.
 */
export async function resolveConnectorLaunchEnv(
  ctx: ActionCtx,
  repoId: Id<"githubRepos">,
  gateway: { baseUrl: string; auth: string },
): Promise<Record<string, string>> {
  const envVars = repoEnvVars(ctx, repoId);
  envVars.catch(() => undefined);
  const { settings, teamId } = await ctx.runQuery(
    internal._connectors.repoSettings.getRepoConnectorSettings,
    { repoId },
  );
  const picked = await Promise.all(
    CONNECTOR_PROVIDERS.map(async (provider) => ({
      provider,
      token: await pickToken(ctx, teamId, provider, envVars),
    })),
  );
  const entries = picked.flatMap(({ provider, token }) => {
    const entry = token && connectorMcpEntry(provider, token, settings, gateway);
    return entry ? [entry] : [];
  });
  return entries.length > 0
    ? { [EVA_CONNECTOR_MCP_ENV]: JSON.stringify(entries) }
    : {};
}

export const resolveLaunchEnv = internalAction({
  args: {
    repoId: v.id("githubRepos"),
    gateway: v.object({ baseUrl: v.string(), auth: v.string() }),
  },
  returns: v.record(v.string(), v.string()),
  handler: async (ctx, args) =>
    await resolveConnectorLaunchEnv(ctx, args.repoId, args.gateway),
});
