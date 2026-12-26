"use node";

import { ConvexError, v } from "convex/values";
import { App } from "octokit";
import { z } from "zod";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { decryptValue, encryptValue } from "../encryption";
import { createOctokit, getGitHubCredentials } from "../githubAuth";
import { refreshOnce } from "../_shared/tokenRefresh";
import { GITHUB_AUTH_REQUIRED } from "./authErrors";

const EXPIRY_SKEW_MS = 60 * 1000;

const NON_EXPIRING_MS = 10 * 365 * 24 * 60 * 60 * 1000;

const octokitErrorSchema = z.object({ status: z.number() });

interface ResolvedToken {
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken: string | null;
  refreshTokenExpiresAt: number | null;
}

function getOAuthApp() {
  const { appId, privateKey, clientId, clientSecret } = getGitHubCredentials();
  if (!clientId || !clientSecret) {
    throw new Error(
      "GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be set in Convex env",
    );
  }
  return new App({ appId, privateKey, oauth: { clientId, clientSecret } })
    .oauth;
}

function parseExpiry(iso: string): number {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    throw new Error(`GitHub returned an unreadable token expiry: ${iso}`);
  }
  return parsed;
}

function toResolvedToken(authentication: {
  token: string;
  expiresAt?: string;
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
}): ResolvedToken {
  return {
    accessToken: authentication.token,
    accessTokenExpiresAt:
      authentication.expiresAt === undefined
        ? Date.now() + NON_EXPIRING_MS
        : parseExpiry(authentication.expiresAt),
    refreshToken: authentication.refreshToken ?? null,
    refreshTokenExpiresAt:
      authentication.refreshTokenExpiresAt === undefined
        ? null
        : parseExpiry(authentication.refreshTokenExpiresAt),
  };
}

async function storeToken(
  ctx: ActionCtx,
  userId: Id<"users">,
  token: ResolvedToken,
): Promise<void> {
  await ctx.runMutation(internal._github.userTokens.putStoredToken, {
    userId,
    accessToken: await encryptValue(token.accessToken),
    accessTokenExpiresAt: token.accessTokenExpiresAt,
    refreshToken:
      token.refreshToken === null ? null : await encryptValue(token.refreshToken),
    refreshTokenExpiresAt: token.refreshTokenExpiresAt,
  });
}

export async function exchangeCodeForUserToken(
  ctx: ActionCtx,
  userId: Id<"users">,
  code: string,
): Promise<void> {
  const { authentication } = await getOAuthApp().createToken({ code });
  await storeToken(ctx, userId, toResolvedToken(authentication));
}

export const completeUserAuthorization = internalAction({
  args: { userId: v.id("users"), code: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await exchangeCodeForUserToken(ctx, args.userId, args.code);
    return null;
  },
});

function isDeadGrant(error: Error): boolean {
  return error.message.includes("bad_refresh_token");
}

async function resolveUserAccessToken(
  ctx: ActionCtx,
  userId: Id<"users">,
): Promise<string | null> {
  return await refreshOnce<string | null>(ctx, `github:${userId}`, async () => {
    const stored = await ctx.runQuery(
      internal._github.userTokens.getStoredToken,
      { userId },
    );
    if (!stored) return { kind: "settled", value: null };
    const now = Date.now();
    if (stored.accessTokenExpiresAt - EXPIRY_SKEW_MS > now) {
      return { kind: "settled", value: await decryptValue(stored.accessToken) };
    }
    const { refreshToken } = stored;
    if (
      !refreshToken ||
      (stored.refreshTokenExpiresAt ?? 0) - EXPIRY_SKEW_MS <= now
    ) {
      return { kind: "settled", value: null };
    }
    return {
      kind: "expired",
      refresh: async () => {
        try {
          const { authentication } = await getOAuthApp().refreshToken({
            refreshToken: await decryptValue(refreshToken),
          });
          const refreshed = toResolvedToken(authentication);
          await storeToken(ctx, userId, refreshed);
          return refreshed.accessToken;
        } catch (error) {
          if (error instanceof Error && isDeadGrant(error)) return null;
          throw error;
        }
      },
    };
  });
}

export interface InstallationRepo {
  id: number;
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
  url: string;
}

export async function listInstallationReposForUser(
  ctx: ActionCtx,
  userId: Id<"users">,
  installationId: number,
): Promise<InstallationRepo[]> {
  const accessToken = await resolveUserAccessToken(ctx, userId);
  if (!accessToken) {
    throw new ConvexError(GITHUB_AUTH_REQUIRED);
  }
  const octokit = createOctokit({ auth: accessToken });
  const repos = await octokit
    .paginate(octokit.rest.apps.listInstallationReposForAuthenticatedUser, {
      installation_id: installationId,
      per_page: 100,
    })
    .catch((error: unknown) => {
      const parsed = octokitErrorSchema.safeParse(error);
      if (
        parsed.success &&
        (parsed.data.status === 403 || parsed.data.status === 404)
      ) {
        throw new Error("Not authorized to inspect this installation");
      }
      throw error;
    });
  return repos.map((repo) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    owner: repo.owner.login,
    private: repo.private,
    url: repo.html_url,
  }));
}

export async function assertUserCanUseRepo(
  ctx: ActionCtx,
  userId: Id<"users">,
  installationId: number,
  owner: string,
  name: string,
): Promise<InstallationRepo> {
  const repos = await listInstallationReposForUser(ctx, userId, installationId);
  const match = repos.find(
    (repo) =>
      repo.owner.toLowerCase() === owner.toLowerCase() &&
      repo.name.toLowerCase() === name.toLowerCase(),
  );
  if (!match) {
    throw new Error("Not authorized to add this repository");
  }
  return match;
}
