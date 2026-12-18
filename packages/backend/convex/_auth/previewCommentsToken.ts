import { z } from "zod";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import {
  PREVIEW_COMMENTS_AUDIENCE,
  PREVIEW_GRANT_ISSUER,
} from "../previewGrantConfig";

const publicJwk = z.object({ kty: z.literal("EC"), crv: z.literal("P-256"), x: z.string(), y: z.string() });
const header = z.object({ alg: z.literal("ES256") });
const claims = z.object({
  iss: z.literal(PREVIEW_GRANT_ISSUER),
  aud: z.union([z.literal(PREVIEW_COMMENTS_AUDIENCE), z.array(z.string()).refine((aud) => aud.includes(PREVIEW_COMMENTS_AUDIENCE))]),
  exp: z.number(),
  sub: z.string(),
  chatId: z.string(),
  sandboxId: z.string(),
});

/** The public half of the preview-grant keypair, the one Eva signs grants and comment tokens with. */
export function getPreviewGrantPublicJwk(): z.infer<typeof publicJwk> {
  const json = process.env.PREVIEW_GRANT_PRIVATE_KEY;
  if (!json) throw new Error("Missing PREVIEW_GRANT_PRIVATE_KEY env var");
  return publicJwk.parse(JSON.parse(json));
}

function base64UrlBytes(part: string): Uint8Array<ArrayBuffer> {
  const binary = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function base64UrlJson(part: string): unknown {
  return JSON.parse(new TextDecoder().decode(base64UrlBytes(part)));
}

/**
 * The user and chat a valid preview comments token names, or null. WebCrypto
 * only, so queries and mutations can check it as well as the Node action. The
 * token travels to the previewed page's own script, so it opens nothing but
 * the functions in this file and the comment ops of the token HTTP API.
 */
export async function verifyPreviewCommentsToken(
  token: string,
): Promise<{ userId: string; chatId: string; sandboxId: string } | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [rawHeader, rawPayload, signature] = parts;
  try {
    if (!header.safeParse(base64UrlJson(rawHeader)).success) return null;
    const jwk = getPreviewGrantPublicJwk();
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      base64UrlBytes(signature),
      new TextEncoder().encode(`${rawHeader}.${rawPayload}`),
    );
    if (!valid) return null;
    const payload = claims.safeParse(base64UrlJson(rawPayload));
    if (!payload.success || payload.data.exp * 1000 <= Date.now()) return null;
    return { userId: payload.data.sub, chatId: payload.data.chatId, sandboxId: payload.data.sandboxId };
  } catch {
    return null;
  }
}

/** The user and chat a valid preview comments token names, as ids, or null. */
export async function previewCommentsTokenCaller(
  db: GenericDatabaseReader<DataModel>,
  token: string,
): Promise<{ userId: Id<"users">; chatId: Id<"sessionChats"> } | null> {
  const verified = await verifyPreviewCommentsToken(token);
  if (!verified) return null;
  const userId = db.normalizeId("users", verified.userId);
  const chatId = db.normalizeId("sessionChats", verified.chatId);
  return userId && chatId ? { userId, chatId } : null;
}
