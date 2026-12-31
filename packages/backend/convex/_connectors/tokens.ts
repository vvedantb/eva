import { v, type Infer } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import {
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "../_generated/server";
import { decryptValue } from "../encryption";
import { getTeamMembership } from "../functions";
import type { ConnectorProvider } from "./providers";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "../validators";
import { connectedAccountStatusValidator } from "../_validators/tableFields";

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export const storedTokenValidator = v.object({
  _id: v.id("connectedAccounts"),
  connectedBy: v.id("users"),
  accessToken: v.string(),
  accessTokenExpiresAt: v.number(),
  refreshToken: v.union(v.string(), v.null()),
  refreshTokenExpiresAt: v.union(v.number(), v.null()),
  workspaceId: v.union(v.string(), v.null()),
  workspaceName: v.union(v.string(), v.null()),
  accountLabel: v.union(v.string(), v.null()),
  actor: connectorActorValidator,
  scopes: v.union(v.string(), v.null()),
  status: connectedAccountStatusValidator,
});

export async function findConnection(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
  provider: ConnectorProvider,
): Promise<Doc<"connectedAccounts"> | null> {
  return await db
    .query("connectedAccounts")
    .withIndex("by_team_and_provider", (q) =>
      q.eq("teamId", teamId).eq("provider", provider),
    )
    .first();
}

export const getStoredToken = internalQuery({
  args: {
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
  },
  returns: v.union(storedTokenValidator, v.null()),
  handler: async (ctx, args) => {
    const row = await findConnection(ctx.db, args.teamId, args.provider);
    if (!row) return null;
    return {
      _id: row._id,
      connectedBy: row.userId,
      accessToken: row.accessToken,
      accessTokenExpiresAt: row.accessTokenExpiresAt,
      refreshToken: row.refreshToken ?? null,
      refreshTokenExpiresAt: row.refreshTokenExpiresAt ?? null,
      workspaceId: row.workspaceId ?? null,
      workspaceName: row.workspaceName ?? null,
      accountLabel: row.accountLabel ?? null,
      actor: row.actor,
      scopes: row.scopes ?? null,
      status: row.status ?? "active",
    };
  },
});

const EXPIRY_SKEW_MS = 60 * 1000;

/**
 * The team's live access token, or `expired` with its row when it needs a
 * refresh. `rejected` is a token the provider just answered 401 to.
 */
export async function readLogin(
  ctx: Pick<ActionCtx, "runQuery">,
  teamId: Id<"teams">,
  provider: ConnectorProvider,
  rejected: string | null,
): Promise<
  | { kind: "settled"; value: string | null }
  | { kind: "expired"; stored: Infer<typeof storedTokenValidator> }
> {
  const stored = await ctx.runQuery(
    internal._connectors.tokens.getStoredToken,
    { teamId, provider },
  );
  if (!stored || stored.status === "needsReconnect") {
    return { kind: "settled", value: null };
  }
  const current = await decryptValue(stored.accessToken);
  const fresh = stored.accessTokenExpiresAt - EXPIRY_SKEW_MS > Date.now();
  return fresh && current !== rejected
    ? { kind: "settled", value: current }
    : { kind: "expired", stored };
}

export const putStoredToken = internalMutation({
  args: {
    teamId: v.id("teams"),
    connectedBy: v.id("users"),
    provider: connectorProviderValidator,
    actor: connectorActorValidator,
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
    refreshToken: v.union(v.string(), v.null()),
    refreshTokenExpiresAt: v.union(v.number(), v.null()),
    workspaceId: v.union(v.string(), v.null()),
    workspaceName: v.union(v.string(), v.null()),
    accountLabel: v.union(v.string(), v.null()),
    scopes: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await findConnection(ctx.db, args.teamId, args.provider);
    const fields = {
      userId: args.connectedBy,
      actor: args.actor,
      accessToken: args.accessToken,
      accessTokenExpiresAt: args.accessTokenExpiresAt,
      refreshToken: args.refreshToken ?? undefined,
      refreshTokenExpiresAt: args.refreshTokenExpiresAt ?? undefined,
      workspaceId: args.workspaceId ?? undefined,
      workspaceName: args.workspaceName ?? undefined,
      accountLabel: args.accountLabel ?? undefined,
      scopes: args.scopes ?? undefined,
      status: "active" as const,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return null;
    }
    await ctx.db.insert("connectedAccounts", {
      provider: args.provider,
      teamId: args.teamId,
      createdAt: now,
      ...fields,
    });
    return null;
  },
});

export const consumeOauthState = internalMutation({
  args: { nonce: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      teamId: v.id("teams"),
      provider: connectorProviderValidator,
      actor: connectorActorValidator,
      returnPath: v.union(v.string(), v.null()),
      codeVerifier: v.union(v.string(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("connectorOauthStates")
      .withIndex("by_nonce", (q) => q.eq("nonce", args.nonce))
      .first();
    if (!row) return null;
    await ctx.db.delete(row._id);
    if (row.expiresAt < Date.now() || !row.teamId) return null;
    return {
      userId: row.userId,
      teamId: row.teamId,
      provider: row.provider,
      actor: row.actor,
      returnPath: row.returnPath ?? null,
      codeVerifier: row.codeVerifier ?? null,
    };
  },
});

/** Removes the connection and hands back its access token to revoke. */
export const takeStoredToken = internalMutation({
  args: {
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const row = await findConnection(ctx.db, args.teamId, args.provider);
    if (!row) return null;
    await ctx.db.delete(row._id);
    return row.accessToken;
  },
});

export const isTeamOwner = internalQuery({
  args: { teamId: v.id("teams"), userId: v.id("users") },
  returns: v.boolean(),
  handler: async (ctx, args) =>
    (await getTeamMembership(ctx.db, args.teamId, args.userId))?.role ===
    "owner",
});

export const purgeExpiredOauthStates = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db
      .query("connectorOauthStates")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", now))
      .take(200);
    for (const row of stale) {
      await ctx.db.delete(row._id);
    }
    return null;
  },
});

async function rowWithGrant(
  db: GenericDatabaseReader<DataModel>,
  id: Id<"connectedAccounts">,
  expectedRefreshToken: string | null,
): Promise<Doc<"connectedAccounts"> | null> {
  const row = await db.get(id);
  return row && (row.refreshToken ?? null) === expectedRefreshToken ? row : null;
}

export const saveRefreshedToken = internalMutation({
  args: {
    id: v.id("connectedAccounts"),
    expectedRefreshToken: v.string(),
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
    refreshToken: v.string(),
    scopes: v.union(v.string(), v.null()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await rowWithGrant(ctx.db, args.id, args.expectedRefreshToken);
    if (!row) return false;
    await ctx.db.patch(row._id, {
      accessToken: args.accessToken,
      accessTokenExpiresAt: args.accessTokenExpiresAt,
      refreshToken: args.refreshToken,
      scopes: args.scopes ?? row.scopes,
      status: "active",
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const markNeedsReconnect = internalMutation({
  args: {
    id: v.id("connectedAccounts"),
    expectedRefreshToken: v.union(v.string(), v.null()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await rowWithGrant(ctx.db, args.id, args.expectedRefreshToken);
    if (!row) return false;
    await ctx.db.patch(row._id, {
      status: "needsReconnect",
      updatedAt: Date.now(),
    });
    return true;
  },
});
