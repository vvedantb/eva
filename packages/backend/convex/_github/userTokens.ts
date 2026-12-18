import { requiredEnv } from "@vvedantb/server";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { authMutation } from "../functions";
import { rejectSandboxCaller } from "../_auth/sandboxIdentity";
import { OAUTH_STATE_TTL_MS } from "../_connectors/tokens";

const storedTokenValidator = v.object({
  accessToken: v.string(),
  accessTokenExpiresAt: v.number(),
  refreshToken: v.union(v.string(), v.null()),
  refreshTokenExpiresAt: v.union(v.number(), v.null()),
});

export const getStoredToken = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(storedTokenValidator, v.null()),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("githubUserTokens")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    if (!row) return null;
    return {
      accessToken: row.accessToken,
      accessTokenExpiresAt: row.accessTokenExpiresAt,
      refreshToken: row.refreshToken ?? null,
      refreshTokenExpiresAt: row.refreshTokenExpiresAt ?? null,
    };
  },
});

export const putStoredToken = internalMutation({
  args: {
    userId: v.id("users"),
    accessToken: v.string(),
    accessTokenExpiresAt: v.number(),
    refreshToken: v.union(v.string(), v.null()),
    refreshTokenExpiresAt: v.union(v.number(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query("githubUserTokens")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .first();
    const fields = {
      accessToken: args.accessToken,
      accessTokenExpiresAt: args.accessTokenExpiresAt,
      refreshToken: args.refreshToken ?? undefined,
      refreshTokenExpiresAt: args.refreshTokenExpiresAt ?? undefined,
      updatedAt: now,
    };
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return null;
    }
    await ctx.db.insert("githubUserTokens", {
      userId: args.userId,
      createdAt: now,
      ...fields,
    });
    return null;
  },
});

export const startUserAuthorization = authMutation({
  args: { installationId: v.union(v.number(), v.null()) },
  returns: v.string(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    const clientId = requiredEnv("GITHUB_CLIENT_ID");
    const siteUrl = requiredEnv("CONVEX_SITE_URL");
    const nonce = crypto.randomUUID();
    await ctx.db.insert("githubOauthStates", {
      nonce,
      userId: ctx.userId,
      installationId: args.installationId ?? undefined,
      expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${siteUrl}/api/github/oauth/callback`,
      state: nonce,
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  },
});

export const consumeOauthState = internalMutation({
  args: { nonce: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      installationId: v.union(v.number(), v.null()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("githubOauthStates")
      .withIndex("by_nonce", (q) => q.eq("nonce", args.nonce))
      .first();
    if (!row) return null;
    await ctx.db.delete(row._id);
    if (row.expiresAt < Date.now()) return null;
    return {
      userId: row.userId,
      installationId: row.installationId ?? null,
    };
  },
});

export const purgeExpiredOauthStates = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db
      .query("githubOauthStates")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", now))
      .take(200);
    for (const row of stale) {
      await ctx.db.delete(row._id);
    }
    return null;
  },
});
