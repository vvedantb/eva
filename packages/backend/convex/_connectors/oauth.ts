"use node";

import { v } from "convex/values";
import { z } from "zod";
import { internal } from "../_generated/api";
import { internalAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { decryptValue, encryptValue } from "../encryption";
import {
  connectionOwnerValidator,
  type ConnectionOwner,
} from "./tokens";
import {
  connectorActorValidator,
  connectorProviderValidator,
} from "../validators";
import {
  CONNECTORS,
  readOAuthClient,
  type ConnectorProvider,
} from "./providers";

const EXPIRY_SKEW_MS = 60 * 1000;
const DEFAULT_ACCESS_TTL_MS = 24 * 60 * 60 * 1000;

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
});
type TokenResponse = z.infer<typeof tokenResponseSchema>;

const linearProfileSchema = z.object({
  data: z
    .object({
      viewer: z
        .object({
          id: z.string().nullish(),
          name: z.string().nullish(),
          email: z.string().nullish(),
        })
        .nullish(),
      organization: z
        .object({ id: z.string().nullish(), name: z.string().nullish() })
        .nullish(),
    })
    .nullish(),
});

const figmaProfileSchema = z.object({
  id: z.string().nullish(),
  email: z.string().nullish(),
  handle: z.string().nullish(),
});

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

function parseExpiryMs(expiresIn: number | undefined): number {
  if (typeof expiresIn === "number" && Number.isFinite(expiresIn)) {
    return Date.now() + expiresIn * 1000;
  }
  return Date.now() + DEFAULT_ACCESS_TTL_MS;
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
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (clientSecret) headers.Authorization = basicAuth(clientId, clientSecret);
  return headers;
}

/** A non-2xx token endpoint reply. 400 and 401 mean the grant itself is dead. */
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
  url: string,
  body: Record<string, string>,
): Promise<TokenResponse> {
  const { clientId, clientSecret } = readOAuthClient(provider);
  const response = await fetch(url, {
    method: "POST",
    headers: clientHeaders(clientId, clientSecret),
    body: formBody({
      ...body,
      client_id: clientId,
      ...CONNECTORS[provider].extraParams,
    }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new TokenEndpointError(
      response.status,
      `${url} failed (${response.status}): ${text.slice(0, 400)}`,
    );
  }
  return tokenResponseSchema.parse(JSON.parse(text));
}

async function fetchProfile(
  provider: ConnectorProvider,
  accessToken: string,
): Promise<Profile> {
  const profile = CONNECTORS[provider].profile;
  const auth = { Authorization: `Bearer ${accessToken}` };
  if (profile.kind === "none") {
    return { workspaceId: null, workspaceName: null, accountLabel: null };
  }
  if (profile.kind === "linear") {
    const response = await fetch("https://api.linear.app/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...auth },
      body: JSON.stringify({
        query: "{ viewer { id name email } organization { id name } }",
      }),
    });
    const json = linearProfileSchema.parse(await response.json());
    const org = json.data?.organization;
    const viewer = json.data?.viewer;
    return {
      workspaceId: org?.id ?? viewer?.id ?? null,
      workspaceName: org?.name ?? null,
      accountLabel: viewer?.email ?? viewer?.name ?? null,
    };
  }
  if (profile.kind === "userInfo") {
    const response = await fetch(profile.url, { headers: auth });
    const json = oidcUserInfoSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (!response.ok || !json.success) {
      return { workspaceId: null, workspaceName: null, accountLabel: null };
    }
    return {
      workspaceId: json.data.sub ?? null,
      workspaceName: null,
      accountLabel: json.data.email ?? json.data.name ?? null,
    };
  }

  const response = await fetch("https://api.figma.com/v1/me", {
    headers: auth,
  });
  const json = figmaProfileSchema.parse(await response.json());
  return {
    workspaceId: json.id ?? null,
    workspaceName: null,
    accountLabel: json.email ?? json.handle ?? null,
  };
}

async function storeToken(
  ctx: ActionCtx,
  args: {
    owner: ConnectionOwner;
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
    owner: args.owner,
    connectedBy: args.connectedBy,
    provider: args.provider,
    actor: args.actor,
    accessToken: encryptValue(args.accessToken),
    accessTokenExpiresAt: args.accessTokenExpiresAt,
    refreshToken:
      args.refreshToken === null ? null : encryptValue(args.refreshToken),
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
    owner: connectionOwnerValidator,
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
    const token = await postToken(args.provider, spec.tokenUrl, body);
    if (!token.access_token) {
      throw new Error(`${spec.label} token response had no access_token`);
    }
    const profile = await fetchProfile(args.provider, token.access_token);
    await storeToken(ctx, {
      owner: args.owner,
      connectedBy: args.userId,
      provider: args.provider,
      actor: args.actor,
      accessToken: token.access_token,
      accessTokenExpiresAt: parseExpiryMs(token.expires_in),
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

/**
 * The owner's live access token, refreshed when it is near expiry. `rejected`
 * is a token the provider just refused before its stored expiry: it is
 * refreshed even when the clock says it is still valid. A sign-in the
 * provider will not refresh becomes `needsReconnect` and is not retried.
 */
export async function resolveAccessToken(
  ctx: ActionCtx,
  owner: ConnectionOwner,
  provider: ConnectorProvider,
  rejected: string | null = null,
): Promise<string | null> {
  const readStored = () =>
    ctx.runQuery(internal._connectors.tokens.getStoredToken, {
      owner,
      provider,
    });
  const liveAfterRace = async (): Promise<string | null> => {
    const after = await readStored();
    if (!after || after.status === "needsReconnect") return null;
    const token = decryptValue(after.accessToken);
    const fresh = after.accessTokenExpiresAt - EXPIRY_SKEW_MS > Date.now();
    return fresh && token !== rejected ? token : null;
  };

  const stored = await readStored();
  if (!stored || stored.status === "needsReconnect") return null;
  const current = decryptValue(stored.accessToken);
  const fresh = stored.accessTokenExpiresAt - EXPIRY_SKEW_MS > Date.now();
  if (fresh && current !== rejected) return current;

  const guard = { id: stored._id, expectedRefreshToken: stored.refreshToken };
  const markNeedsReconnect = () =>
    ctx.runMutation(internal._connectors.tokens.markNeedsReconnect, guard);
  if (!stored.refreshToken) {
    return (await markNeedsReconnect()) ? null : await liveAfterRace();
  }

  let token: TokenResponse;
  try {
    token = await postToken(provider, CONNECTORS[provider].refreshUrl, {
      refresh_token: decryptValue(stored.refreshToken),
      grant_type: "refresh_token",
    });
  } catch (error) {
    if (!(error instanceof TokenEndpointError) || !error.grantRejected) {
      throw error;
    }
    if (!(await markNeedsReconnect())) return await liveAfterRace();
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
      accessToken: encryptValue(token.access_token),
      accessTokenExpiresAt: parseExpiryMs(token.expires_in),
      refreshToken: token.refresh_token
        ? encryptValue(token.refresh_token)
        : stored.refreshToken,
      scopes: scopeString(token.scope),
    },
  );
  return saved ? token.access_token : await liveAfterRace();
}

export const revokeAndDelete = internalAction({
  args: {
    owner: connectionOwnerValidator,
    provider: connectorProviderValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const stored = await ctx.runQuery(
      internal._connectors.tokens.getStoredToken,
      { owner: args.owner, provider: args.provider },
    );
    if (!stored) return null;
    const endpoint = CONNECTORS[args.provider].revokeUrl;
    if (endpoint) {
      try {
        const { clientId, clientSecret } = readOAuthClient(args.provider);
        await fetch(endpoint, {
          method: "POST",
          headers: clientHeaders(clientId, clientSecret),
          body: formBody({
            token: decryptValue(stored.accessToken),
            client_id: clientId,
          }),
        });
      } catch {
      }
    }
    await ctx.runMutation(internal._connectors.tokens.deleteStoredToken, {
      owner: args.owner,
      provider: args.provider,
    });
    return null;
  },
});
