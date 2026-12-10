"use node";

import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { resolveAllEnvVars } from "../envVarResolver";
import { connectorProviderValidator } from "../validators";
import { pickConnectorToken, type PickedConnectorToken } from "./pick";
import {
  CONNECTORS,
  CONNECTOR_PROVIDERS,
  pickEnvToken,
  type ConnectorProvider,
} from "./providers";
import { resolveUserAccessToken } from "./oauth";

async function envTokenForRepo(
  ctx: ActionCtx,
  provider: ConnectorProvider,
  repoId: Id<"githubRepos"> | null,
): Promise<string | null> {
  if (!repoId) return null;
  const envVars = await resolveAllEnvVars(ctx, repoId);
  return pickEnvToken(envVars, provider);
}

export async function resolveConnectorToken(
  ctx: ActionCtx,
  userId: Id<"users">,
  provider: ConnectorProvider,
  repoId: Id<"githubRepos"> | null,
): Promise<PickedConnectorToken | null> {
  const [oauthToken, envToken] = await Promise.all([
    resolveUserAccessToken(ctx, userId, provider).catch(
      (): string | null => null,
    ),
    envTokenForRepo(ctx, provider, repoId),
  ]);
  return pickConnectorToken(oauthToken, envToken);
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
 * Env injected at sandbox launch: each official MCP gets a bearer when an
 * OAuth token exists, or an env key the MCP accepts (Linear only; Figma
 * rejects PATs and Paper has none).
 */
export async function resolveConnectorLaunchEnv(
  ctx: ActionCtx,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
): Promise<Record<string, string>> {
  const env: Record<string, string> = {};
  const pickedByProvider = await Promise.all(
    CONNECTOR_PROVIDERS.map(async (provider) => ({
      provider,
      picked: await resolveConnectorToken(ctx, userId, provider, repoId),
    })),
  );
  for (const { provider, picked } of pickedByProvider) {
    if (!picked) continue;
    const spec = CONNECTORS[provider];
    if (picked.source === "oauth" && spec.apiKeyEnv) {
      env[spec.apiKeyEnv] = picked.token;
    }
    if (picked.source === "oauth" || spec.mcpAcceptsEnvKey) {
      env[`${spec.mcpEnvPrefix}_AUTH`] = picked.token;
      env[`${spec.mcpEnvPrefix}_URL`] = spec.mcpUrl;
    }
  }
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
