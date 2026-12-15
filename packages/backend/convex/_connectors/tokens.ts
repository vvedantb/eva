import { v, type Infer } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { internalMutation, internalQuery } from "../_generated/server";
import { getTeamMembership } from "../functions";
import type { ConnectorProvider } from "./providers";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "../validators";
import { connectedAccountStatusValidator } from "../_validators/tableFields";

/** How long an OAuth authorize-hop nonce stays redeemable (connectors and GitHub). */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

/** Whose sign-in: a person's own, or a team's connection. */
export const connectionOwnerValidator = v.union(
  v.object({ kind: v.literal("user"), userId: v.id("users") }),
  v.object({ kind: v.literal("team"), teamId: v.id("teams") }),
);
export type ConnectionOwner = Infer<typeof connectionOwnerValidator>;

const storedTokenValidator = v.object({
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

/** The owner's sign-in for `provider`; a personal lookup never returns a team's row. */
export async function findConnection(
  db: GenericDatabaseReader<DataModel>,
  owner: ConnectionOwner,
  provider: ConnectorProvider,
): Promise<Doc<"connectedAccounts"> | null> {
  if (owner.kind === "team") {
    return await db
      .query("connectedAccounts")
      .withIndex("by_team_and_provider", (q) =>
        q.eq("teamId", owner.teamId).eq("provider", provider),
      )
      .first();
  }
  return await db
    .query("connectedAccounts")
    .withIndex("by_user_provider_team", (q) =>
      q
        .eq("userId", owner.userId)
        .eq("provider", provider)
        .eq("teamId", undefined),
    )
    .first();
}

export const getStoredToken = internalQuery({
  args: {
    owner: connectionOwnerValidator,
    provider: connectorProviderValidator,
  },
  returns: v.union(storedTokenValidator, v.null()),
  handler: async (ctx, args) => {
    const row = await findConnection(ctx.db, args.owner, args.provider);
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

export const putStoredToken = internalMutation({
  args: {
    owner: connectionOwnerValidator,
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
    const existing = await findConnection(ctx.db, args.owner, args.provider);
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
      teamId: args.owner.kind === "team" ? args.owner.teamId : undefined,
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
      owner: connectionOwnerValidator,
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
    if (row.expiresAt < Date.now()) return null;
    return {
      userId: row.userId,
      owner: row.teamId
        ? { kind: "team" as const, teamId: row.teamId }
        : { kind: "user" as const, userId: row.userId },
      provider: row.provider,
      actor: row.actor,
      returnPath: row.returnPath ?? null,
      codeVerifier: row.codeVerifier ?? null,
    };
  },
});

export const deleteStoredToken = internalMutation({
  args: {
    owner: connectionOwnerValidator,
    provider: connectorProviderValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await findConnection(ctx.db, args.owner, args.provider);
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/** Team connections are managed by team owners only. */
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

/**
 * Writes only while the row still holds the grant the caller read
 * (`expectedRefreshToken`, as stored). A disconnect, a reconnect or another
 * request's refresh changes or removes it, and the caller re-reads instead of
 * overwriting that newer state. Edits to other fields do not block.
 */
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

/** Marks a sign-in `needsReconnect`, under the same grant guard. */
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
