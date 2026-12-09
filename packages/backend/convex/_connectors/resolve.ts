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
import { resolveUserAccessToken } from "./oauth";
import {
  connectorMcpEntry,
  EVA_CONNECTOR_MCP_ENV,
  isConnectorEnabled,
  type ConnectorMcpEntry,
} from "./launchEntry";

async function envTokenForRepo(
  ctx: ActionCtx,
  provider: ConnectorProvider,
  repoId: Id<"githubRepos"> | null,
): Promise<string | null> {
  if (!repoId) return null;
  const envVars = await resolveAllEnvVars(ctx, repoId);
  return pickEnvToken(envVars, provider);
}

async function accessTokenOrNull(
  ctx: ActionCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
): Promise<string | null> {
  return await resolveUserAccessToken(ctx, userId, provider).catch(
    (): string | null => null,
  );
}

/** Own sign-in, then a teammate's shared sign-in, then a team or repo env key. */
export async function resolveConnectorToken(
  ctx: ActionCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
  repoId: Id<"githubRepos"> | null,
): Promise<PickedConnectorToken | null> {
  const [ownToken, envToken] = await Promise.all([
    accessTokenOrNull(ctx, userId, provider),
    envTokenForRepo(ctx, provider, repoId),
  ]);
  if (ownToken) return pickConnectorToken(ownToken, envToken);
  const sharedOwnerId = await ctx.runQuery(
    internal._connectors.tokens.getSharedConnectionOwner,
    { userId, provider },
  );
  const sharedToken = sharedOwnerId
    ? await accessTokenOrNull(ctx, sharedOwnerId, provider)
    : null;
  return pickConnectorToken(sharedToken, envToken);
}

export const resolveAccessToken = internalAction({
  args: {
    userId: v.id("users"),
    provider: connectorProviderValidator,
    repoId: v.union(v.id("githubRepos"), v.null()),
  },
  returns: v.union(
    v.object({
      token: v.string(),
      source: v.union(v.literal("oauth"), v.literal("env")),
    }),
    v.null(),
  ),
  handler: async (ctx, args) =>
    await resolveConnectorToken(ctx, args.userId, args.provider, args.repoId),
});

/**
 * Env injected at sandbox launch: the repo's enabled connectors as one
 * `EVA_CONNECTOR_MCP` list, plus the raw OAuth token for CLI use where the
 * connector has one (`LINEAR_API_KEY`, `FIGMA_API_KEY`).
 */
export async function resolveConnectorLaunchEnv(
  ctx: ActionCtx,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
): Promise<Record<string, string>> {
  const settings = await ctx.runQuery(
    internal._connectors.repoSettings.getRepoConnectorSettings,
    { repoId },
  );
  const enabled = CONNECTOR_PROVIDERS.filter((provider) =>
    isConnectorEnabled(provider, settings),
  );
  const picked = await Promise.all(
    enabled.map(async (provider) => ({
      provider,
      token: await resolveConnectorToken(ctx, userId, provider, repoId),
    })),
  );
  const env: Record<string, string> = {};
  const entries: ConnectorMcpEntry[] = [];
  for (const { provider, token } of picked) {
    if (!token) continue;
    const apiKeyEnv = CONNECTORS[provider].apiKeyEnv;
    if (token.source === "oauth" && apiKeyEnv) env[apiKeyEnv] = token.token;
    const entry = connectorMcpEntry(provider, token, settings);
    if (entry) entries.push(entry);
  }
  if (entries.length > 0) env[EVA_CONNECTOR_MCP_ENV] = JSON.stringify(entries);
  return env;
}

export const resolveLaunchEnv = internalAction({
  args: {
    userId: v.id("users"),
    repoId: v.id("githubRepos"),
  },
  returns: v.record(v.string(), v.string()),
  handler: async (ctx, args) =>
    await resolveConnectorLaunchEnv(ctx, args.userId, args.repoId),
});
