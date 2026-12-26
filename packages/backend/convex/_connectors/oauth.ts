"use node";

import { v, type Infer } from "convex/values";
import { z } from "zod";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { decryptValue, encryptValue } from "../encryption";
import { convexTeamId, revokeConvexToken } from "./convexApi";
import { refreshOnce } from "../_shared/tokenRefresh";
import { readLogin, type storedTokenValidator } from "./tokens";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "../validators";
import {
  CONNECTORS,
  readOAuthClient,
  type ConnectorProvider,
} from "./providers";

const DEFAULT_ACCESS_TTL_MS = 24 * 60 * 60 * 1000;
const USE_UNTIL_REJECTED_MS = 10 * 365 * 24 * 60 * 60 * 1000;
const TOKEN_REQUEST_TIMEOUT_MS = 15_000;

function orUndefined<T>(value: T | null | undefined): T | undefined {
  return value ?? undefined;
}

const tokenResponseSchema = z.object({
  access_token: z.string().nullish().transform(orUndefined),
  refresh_token: z.string().nullish().transform(orUndefined),
  expires_in: z.number().nullish().transform(orUndefined),
  scope: z
    .union([z.string(), z.array(z.string())])
    .nullish()
    .transform(orUndefined),
  error: z.string().nullish().transform(orUndefined),
});
type TokenResponse = z.infer<typeof tokenResponseSchema>;

const oidcUserInfoSchema = z.object({
  sub: z.string().nullish(),
  email: z.string().nullish(),
  name: z.string().nullish(),
});

interface Profile {
  workspaceId: string | null;
  workspaceName: string | null;
  accountLabel: string | null;
}

function basicAuth(clientId: string, clientSecret: string): string {
  return `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
}

function formBody(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

function parseExpiryMs(
  expiresIn: number | undefined,
  refreshable: boolean,
): number {
  if (typeof expiresIn === "number" && Number.isFinite(expiresIn)) {
    return Date.now() + expiresIn * 1000;
  }
  return Date.now() + (refreshable ? DEFAULT_ACCESS_TTL_MS : USE_UNTIL_REJECTED_MS);
}

function scopeString(scope: string | string[] | undefined): string | null {
  if (Array.isArray(scope)) return scope.join(" ");
  return scope ?? null;
}

function clientHeaders(
  clientId: string,
  clientSecret: string | null,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (clientSecret) headers.Authorization = basicAuth(clientId, clientSecret);
  return headers;
}

/** A token endpoint refusal. 400 and 401 mean the grant itself is dead. */
export class TokenEndpointError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }

  get grantRejected(): boolean {
    return this.status === 400 || this.status === 401;
  }
}

async function postToken(
  provider: ConnectorProvider,
  endpoint: "tokenUrl" | "refreshUrl",
  body: Record<string, string>,
): Promise<TokenResponse> {
  const { oauth, clientId, clientSecret } = readOAuthClient(provider);
  const url = oauth[endpoint];
  const secretInBody =
    oauth.client.kind === "registeredApp" && oauth.client.secretIn === "body";
  const response = await fetch(url, {
    method: "POST",
    headers: clientHeaders(clientId, secretInBody ? null : clientSecret),
    body: formBody({
      ...body,
      client_id: clientId,
      ...(secretInBody && clientSecret ? { client_secret: clientSecret } : {}),
      ...oauth.extraParams,
    }),
    signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new TokenEndpointError(
      response.status,
      `${url} failed (${response.status}): ${text.slice(0, 400)}`,
    );
  }
  const token = tokenResponseSchema.parse(JSON.parse(text));
  const refusedWithHttp200 = token.error;
  if (refusedWithHttp200) {
    throw new TokenEndpointError(400, `${url} failed: ${refusedWithHttp200}`);
  }
  return token;
}

async function fetchProfile(
  provider: ConnectorProvider,
  accessToken: string,
): Promise<Profile> {
  const none = { workspaceId: null, workspaceName: null, accountLabel: null };
  const profile = CONNECTORS[provider].oauth?.profile;
  if (profile?.kind === "convexTeam") {
    return { ...none, workspaceId: await convexTeamId(accessToken) };
  }
  if (profile?.kind !== "userInfo") return none;
  const response = await fetch(profile.url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = oidcUserInfoSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!response.ok || !json.success) return none;
  return {
    workspaceId: json.data.sub ?? null,
    workspaceName: null,
    accountLabel: json.data.email ?? json.data.name ?? null,
  };
}

async function storeToken(
  ctx: ActionCtx,
  args: {
    teamId: Id<"teams">;
    connectedBy: Id<"users">;
    provider: ConnectorProvider;
    actor: "user" | "app";
    accessToken: string;
    accessTokenExpiresAt: number;
    refreshToken: string | null;
    refreshTokenExpiresAt: number | null;
    workspaceId: string | null;
    workspaceName: string | null;
    accountLabel: string | null;
    scopes: string | null;
  },
): Promise<void> {
  await ctx.runMutation(internal._connectors.tokens.putStoredToken, {
    teamId: args.teamId,
    connectedBy: args.connectedBy,
    provider: args.provider,
    actor: args.actor,
    accessToken: await encryptValue(args.accessToken),
    accessTokenExpiresAt: args.accessTokenExpiresAt,
    refreshToken:
      args.refreshToken === null ? null : await encryptValue(args.refreshToken),
    refreshTokenExpiresAt: args.refreshTokenExpiresAt,
    workspaceId: args.workspaceId,
    workspaceName: args.workspaceName,
    accountLabel: args.accountLabel,
    scopes: args.scopes,
  });
}

export const completeAuthorization = internalAction({
  args: {
    userId: v.id("users"),
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
    actor: connectorActorValidator,
    code: v.string(),
    redirectUri: v.string(),
    codeVerifier: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const spec = CONNECTORS[args.provider];
    const body: Record<string, string> = {
      code: args.code,
      redirect_uri: args.redirectUri,
      grant_type: "authorization_code",
    };
    if (args.codeVerifier) body.code_verifier = args.codeVerifier;
    const token = await postToken(args.provider, "tokenUrl", body);
    if (!token.access_token) {
      throw new Error(`${spec.label} token response had no access_token`);
    }
    const profile = await fetchProfile(args.provider, token.access_token);
    await storeToken(ctx, {
      teamId: args.teamId,
      connectedBy: args.userId,
      provider: args.provider,
      actor: args.actor,
      accessToken: token.access_token,
      accessTokenExpiresAt: parseExpiryMs(
        token.expires_in,
        token.refresh_token !== undefined,
      ),
      refreshToken: token.refresh_token ?? null,
      refreshTokenExpiresAt: null,
      workspaceId: profile.workspaceId,
      workspaceName: profile.workspaceName,
      accountLabel: profile.accountLabel,
      scopes: scopeString(token.scope),
    });
    return null;
  },
});

async function resolveAccessToken(
  ctx: ActionCtx,
  teamId: Id<"teams">,
  provider: ConnectorProvider,
  rejected: string | null,
): Promise<string | null> {
  return await refreshOnce<string | null>(
    ctx,
    `connector:${teamId}:${provider}`,
    async () => {
      const login = await readLogin(ctx, teamId, provider, rejected);
      if (login.kind === "settled") return login;
      return {
        kind: "expired",
        refresh: () =>
          refreshStoredToken(ctx, provider, login.stored, () =>
            resolveAccessToken(ctx, teamId, provider, rejected),
          ),
      };
    },
  );
}

export const renewAccessToken = internalAction({
  args: {
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
    rejected: v.union(v.string(), v.null()),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args): Promise<string | null> =>
    await resolveAccessToken(ctx, args.teamId, args.provider, args.rejected),
});

async function refreshStoredToken(
  ctx: ActionCtx,
  provider: ConnectorProvider,
  stored: Pick<Infer<typeof storedTokenValidator>, "_id" | "refreshToken">,
  reread: () => Promise<string | null>,
): Promise<string | null> {
  const markNeedsReconnect = () =>
    ctx.runMutation(internal._connectors.tokens.markNeedsReconnect, {
      id: stored._id,
      expectedRefreshToken: stored.refreshToken,
    });
  if (!stored.refreshToken) {
    return (await markNeedsReconnect()) ? null : await reread();
  }

  let token: TokenResponse;
  try {
    token = await postToken(provider, "refreshUrl", {
      refresh_token: await decryptValue(stored.refreshToken),
      grant_type: "refresh_token",
    });
  } catch (error) {
    if (
      error instanceof TokenEndpointError &&
      error.grantRejected &&
      !(await markNeedsReconnect())
    ) {
      return await reread();
    }
    throw error;
  }
  if (!token.access_token) {
    throw new Error(`${CONNECTORS[provider].label} refresh had no access_token`);
  }

  const saved = await ctx.runMutation(
    internal._connectors.tokens.saveRefreshedToken,
    {
      id: stored._id,
      expectedRefreshToken: stored.refreshToken,
      accessToken: await encryptValue(token.access_token),
      accessTokenExpiresAt: parseExpiryMs(token.expires_in, true),
      refreshToken: token.refresh_token
        ? await encryptValue(token.refresh_token)
        : stored.refreshToken,
      scopes: scopeString(token.scope),
    },
  );
  return saved ? token.access_token : await reread();
}

export const revokeAndDelete = internalAction({
  args: {
    teamId: v.id("teams"),
    provider: connectorProviderValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const accessToken = await ctx.runMutation(
      internal._connectors.tokens.takeStoredToken,
      { teamId: args.teamId, provider: args.provider },
    );
    if (accessToken === null) return null;
    if (args.provider === "convex") {
      await revokeConvexToken(await decryptValue(accessToken)).catch(() => {});
      return null;
    }
    const endpoint = CONNECTORS[args.provider].oauth?.revokeUrl;
    if (endpoint) {
      try {
        const { clientId, clientSecret } = readOAuthClient(args.provider);
        await fetch(endpoint, {
          method: "POST",
          headers: clientHeaders(clientId, clientSecret),
          body: formBody({
            token: await decryptValue(accessToken),
            client_id: clientId,
          }),
        });
      } catch {
      }
    }
    return null;
  },
});
