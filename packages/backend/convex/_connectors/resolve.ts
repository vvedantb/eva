import { errorMessage } from "@vvedantb/server";
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { resolveAllEnvVars } from "../envVarResolver";
import { pickConnectorToken, type PickedConnectorToken } from "./pick";
import {
  CONNECTOR_PROVIDERS,
  CONNECTORS,
  pickEnvToken,
  type ConnectorProvider,
} from "./providers";
import { readLogin } from "./tokens";
import {
  connectorMcpEntry,
  connectorUpstream,
  EVA_CONNECTOR_MCP_ENV,
  type ConnectorUpstream,
} from "./launchEntry";

export type ConnectorCtx = Pick<ActionCtx, "runAction" | "runQuery">;

async function repoEnvVars(
  ctx: ConnectorCtx,
  repoId: Id<"githubRepos"> | null,
): Promise<Record<string, string>> {
  return repoId ? await resolveAllEnvVars(ctx, repoId) : {};
}

/** The team's sign-in token. Pass the token the provider just refused as `rejected`. */
export async function accessTokenOrNull(
  ctx: ConnectorCtx,
  teamId: Id<"teams">,
  provider: ConnectorProvider,
  rejected: string | null,
): Promise<string | null> {
  try {
    const login = await readLogin(ctx, teamId, provider, rejected);
    return login.kind === "settled"
      ? login.value
      : await ctx.runAction(internal._connectors.oauth.renewAccessToken, {
          teamId,
          provider,
          rejected,
        });
  } catch (error) {
    console.warn(
      `[connectors] ${provider} token refresh failed teamId=${teamId}: ${errorMessage(error)}`,
    );
    return null;
  }
}

async function pickToken(
  ctx: ConnectorCtx,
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

/** Runs in the gateway's HTTP action. Only a token refresh starts a Node action. */
export async function resolveGatewayTarget(
  ctx: ConnectorCtx,
  args: {
    clerkUserId: string;
    repoId: string;
    provider: ConnectorProvider;
    rejected: string | null;
  },
): Promise<ConnectorUpstream | null> {
  const caller = await ctx.runQuery(
    internal._connectors.repoSettings.getGatewayCaller,
    { clerkUserId: args.clerkUserId, repoId: args.repoId },
  );
  if (!caller) return null;
  const { envKeys } = CONNECTORS[args.provider];
  const token = await pickToken(
    ctx,
    caller.teamId,
    args.provider,
    envKeys.length > 0
      ? resolveAllEnvVars(ctx, caller.repoId, envKeys)
      : Promise.resolve({}),
    args.rejected,
  );
  return token ? connectorUpstream(args.provider, token, caller.settings) : null;
}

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
