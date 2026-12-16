"use node";

import { createHmac } from "node:crypto";
import { v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { importJWK, jwtVerify, SignJWT, type JWK } from "jose";
import {
  PREVIEW_COMMENTS_AUDIENCE,
  PREVIEW_COMMENTS_TTL_SECONDS,
  PREVIEW_GRANT_AUDIENCE,
  PREVIEW_GRANT_ISSUER,
  PREVIEW_GRANT_PARAM,
  PREVIEW_GRANT_TTL_SECONDS,
} from "./previewGrantConfig";
import { assertActionSandboxAccess } from "./functions";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { tryGetEvaBaseUrl } from "./_env/webAppUrl";
import { getSandboxHandle } from "./_sandbox_runtime/helpers";

function readPrivateJwk(): JWK {
  const json = process.env.PREVIEW_GRANT_PRIVATE_KEY;
  if (!json) {
    throw new Error("Missing PREVIEW_GRANT_PRIVATE_KEY env var");
  }
  const jwk: JWK = JSON.parse(json);
  return jwk;
}

/**
 * Returns the public half of the preview-grant keypair (private `d` removed),
 * safe to embed in the sandbox proxy. Missing key material fails closed so a
 * deployment mistake cannot silently publish unauthenticated previews.
 */
export function getPreviewGrantPublicJwk(): JWK {
  const json = process.env.PREVIEW_GRANT_PRIVATE_KEY;
  if (!json) throw new Error("Missing PREVIEW_GRANT_PRIVATE_KEY env var");
  const jwk: JWK = JSON.parse(json);
  const publicJwk: JWK = { ...jwk };
  delete publicJwk.d;
  return publicJwk;
}

/**
 * Per-port key material. The proxy mixes in a fresh nonce at startup so a
 * resumed sandbox requires a fresh preview session.
 */
export function previewSessionSecret(sandboxId: string, port: number): string {
  const d = readPrivateJwk().d;
  if (!d) throw new Error("PREVIEW_GRANT_PRIVATE_KEY has no private part");
  return createHmac("sha256", d)
    .update(`eva-preview-session:${sandboxId}:${port}`)
    .digest("hex");
}

/**
 * Signs the token a direct sandbox link uses for preview comments. It names
 * one user and one chat, is signed with the grant key (the sandbox holds only
 * the public half) and carries its own audience, so a grant cannot stand in.
 */
export async function signPreviewCommentsToken(params: {
  userId: string;
  chatId: string;
  sandboxId: string;
}): Promise<string> {
  const privateJwk = readPrivateJwk();
  const kid = typeof privateJwk.kid === "string" ? privateJwk.kid : "preview-1";
  const key = await importJWK(privateJwk, "ES256");
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({
    chatId: params.chatId,
    sandboxId: params.sandboxId,
  })
    .setProtectedHeader({ alg: "ES256", kid })
    .setSubject(params.userId)
    .setIssuer(PREVIEW_GRANT_ISSUER)
    .setAudience(PREVIEW_COMMENTS_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + PREVIEW_COMMENTS_TTL_SECONDS)
    .sign(key);
}

/** The user and chat a valid preview comments token names, or null. */
export async function verifyPreviewCommentsToken(
  token: string,
): Promise<{ userId: string; chatId: string; sandboxId: string } | null> {
  try {
    const key = await importJWK(getPreviewGrantPublicJwk(), "ES256");
    const { payload } = await jwtVerify(token, key, {
      issuer: PREVIEW_GRANT_ISSUER,
      audience: PREVIEW_COMMENTS_AUDIENCE,
    });
    const { sub, chatId, sandboxId } = payload;
    if (
      typeof sub !== "string" ||
      typeof chatId !== "string" ||
      typeof sandboxId !== "string"
    ) {
      return null;
    }
    return { userId: sub, chatId, sandboxId };
  } catch {
    return null;
  }
}

interface PreviewGrantComments {
  token: string;
  site: string;
  view: string;
}

/**
 * The comments claims every user-facing grant carries, so a page opened at the
 * top level (new tab, `/p/…` link, `/preview-auth`) gets Comments and "Send to
 * Eva". Undefined when the sandbox has no session chat the user may open.
 */
async function previewGrantComments(
  ctx: ActionCtx,
  args: { clerkUserId: string; repoId: Id<"githubRepos">; sandboxId: string },
): Promise<PreviewGrantComments | undefined> {
  const site = process.env.CONVEX_SITE_URL;
  if (!site) return undefined;
  const target = await ctx.runQuery(internal.previewComments.linkTarget, args);
  if (!target) return undefined;
  const webUrl = tryGetEvaBaseUrl();
  return {
    site,
    view: webUrl && target.webPath ? webUrl + target.webPath : "",
    token: await signPreviewCommentsToken({
      userId: target.userId,
      chatId: target.chatId,
      sandboxId: args.sandboxId,
    }),
  };
}

/**
 * Signs a short-lived ES256 grant for one sandbox + port, with the comments
 * claims for `sub` on `repoId`.
 */
export async function signUserPreviewGrant(
  ctx: ActionCtx,
  params: {
    sandboxId: string;
    port: number;
    sub: string;
    repoId: Id<"githubRepos">;
  },
): Promise<string> {
  return await signPreviewGrant({
    sandboxId: params.sandboxId,
    port: params.port,
    sub: params.sub,
    comments: await previewGrantComments(ctx, {
      clerkUserId: params.sub,
      repoId: params.repoId,
      sandboxId: params.sandboxId,
    }),
  });
}

/** Signs a short-lived ES256 preview grant bound to a specific sandbox + port. */
export async function signPreviewGrant(params: {
  sandboxId: string;
  port: number;
  sub: string;
  comments?: PreviewGrantComments;
}): Promise<string> {
  const privateJwk = readPrivateJwk();
  const kid = typeof privateJwk.kid === "string" ? privateJwk.kid : "preview-1";
  const key = await importJWK(privateJwk, "ES256");
  const now = Math.floor(Date.now() / 1000);

  return await new SignJWT({
    sandboxId: params.sandboxId,
    port: params.port,
    ...(params.comments
      ? {
          ct: params.comments.token,
          site: params.comments.site,
          view: params.comments.view,
        }
      : {}),
  })
    .setProtectedHeader({ alg: "ES256", kid })
    .setSubject(params.sub)
    .setIssuer(PREVIEW_GRANT_ISSUER)
    .setAudience(PREVIEW_GRANT_AUDIENCE)
    .setJti(crypto.randomUUID())
    .setIssuedAt(now)
    .setExpirationTime(now + PREVIEW_GRANT_TTL_SECONDS)
    .sign(key);
}

/**
 * Mints a preview grant for the signed-in user, after confirming they have
 * access to the repo, and returns the URL to send the browser to. Called by
 * the `/preview-auth` handshake route when a cold/shared preview link is
 * opened.
 *
 * The grant is a bearer token for the whole sandbox, so the backend picks
 * where it goes: the sandbox's own preview origin for `port`, read from the
 * provider. Only the path, query and hash come from the caller, so a crafted
 * link cannot send the grant to another host.
 */
export const mintPreviewGrant = action({
  args: {
    sandboxId: v.string(),
    port: v.number(),
    repoId: v.string(),
    path: v.string(),
  },
  returns: v.string(),
  handler: async (ctx, args): Promise<string> => {
    await rejectSandboxCaller(ctx);
    if (!Number.isInteger(args.port) || args.port < 1 || args.port > 65535) {
      throw new Error(`Invalid preview port: ${args.port}`);
    }
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const repo = await ctx.runQuery(api.githubRepos.getByIdString, {
      repoId: args.repoId,
    });
    if (!repo) {
      throw new Error("Not authorized to access this repository");
    }
    await assertActionSandboxAccess(ctx, repo._id, args.sandboxId);

    const handle = await getSandboxHandle(ctx, repo._id, args.sandboxId);
    const preview = await handle.previewUrl(args.port);
    const grant = await signUserPreviewGrant(ctx, {
      sandboxId: args.sandboxId,
      port: args.port,
      sub: identity.subject,
      repoId: repo._id,
    });

    const requested = new URL(args.path, "https://eva.invalid");
    const target = new URL(preview.url);
    target.protocol = "https:";
    target.pathname = requested.pathname;
    target.search = requested.search;
    target.hash = requested.hash;
    target.searchParams.set(PREVIEW_GRANT_PARAM, grant);
    return target.toString();
  },
});
