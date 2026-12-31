"use node";

import { z } from "zod";
import type { GenericActionCtx } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { decryptValue, encryptValue } from "../encryption";
import { refreshOnce } from "../_shared/tokenRefresh";

const authSchema = z
  .object({
    tokens: z
      .object({ access_token: z.string(), refresh_token: z.string().min(1) })
      .passthrough(),
    last_refresh: z.string().nullish(),
  })
  .passthrough();
const responseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).nullish(),
  id_token: z.string().min(1).nullish(),
});

export function parseLogin(raw: string) {
  try {
    return authSchema.safeParse(JSON.parse(raw)).data;
  } catch {
    return undefined;
  }
}

export function needsRefresh(login: z.infer<typeof authSchema>, now: number) {
  const last = Date.parse(login.last_refresh ?? "");
  if (!Number.isFinite(last) || now - last >= 7 * 86400000) return true;
  try {
    const payload = login.tokens.access_token.split(".")[1];
    if (!payload) return false;
    const { exp } = z
      .object({ exp: z.number() })
      .parse(JSON.parse(Buffer.from(payload, "base64url").toString()));
    return exp * 1000 <= now + 3600000;
  } catch {
    return false;
  }
}

export async function renew(
  login: z.infer<typeof authSchema>,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const res = await request("https://auth.openai.com/oauth/token", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: "app_EMoamEEZ73f0CkXaXp7hrann",
      refresh_token: login.tokens.refresh_token,
    }),
  });
  if (res.status === 400 || res.status === 401)
    throw new Error(
      "Codex could not renew this login. Sign in again and replace the saved Codex credential in EVA.",
    );
  if (!res.ok) throw new Error("Codex refresh unavailable. Retry shortly.");
  const parsed = responseSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new Error("Invalid Codex refresh response");
  const { access_token, refresh_token, id_token } = parsed.data;
  return {
    ...login,
    last_refresh: new Date().toISOString(),
    tokens: {
      ...login.tokens,
      access_token,
      refresh_token: refresh_token ?? login.tokens.refresh_token,
      ...(id_token ? { id_token } : {}),
    },
  };
}

function launchEnv(raw: string) {
  const login = parseLogin(raw);
  const auth = login
    ? JSON.stringify({
        ...login,
        tokens: { ...login.tokens, refresh_token: "" },
      })
    : raw;
  return { CODEX_AUTH_JSON: auth, CODEX_AUTH_JSON_BASE64: "" };
}

export async function codexLaunchEnv(
  ctx: GenericActionCtx<DataModel>,
  args: {
    repoId: Id<"githubRepos">;
    ownerUserId: Id<"users">;
    accountId?: Id<"userProviderAccounts">;
  },
): Promise<Record<string, string>> {
  const source = await ctx.runQuery(internal.codexCredentials.read, args);
  if (!source) return {};
  return await refreshOnce<Record<string, string>>(
    ctx,
    `codex:${source.id}`,
    async () => {
      const current = await ctx.runQuery(internal.codexCredentials.read, args);
      if (!current) return { kind: "settled", value: {} };
      const value = await decryptValue(current.value);
      const base64 = current.key === "CODEX_AUTH_JSON_BASE64";
      const raw = base64 ? Buffer.from(value, "base64").toString() : value;
      const login = parseLogin(raw);
      if (!login || !needsRefresh(login, Date.now())) {
        return { kind: "settled", value: launchEnv(raw) };
      }
      return {
        kind: "expired",
        refresh: async () => {
          const next = JSON.stringify(await renew(login));
          const saved = await ctx.runMutation(internal.codexCredentials.rotate, {
            id: current.id,
            key: current.key,
            previous: current.value,
            next: await encryptValue(
              base64 ? Buffer.from(next).toString("base64") : next,
            ),
          });
          if (!saved)
            throw new Error(
              "Codex credentials changed during renewal. Retry the session.",
            );
          return launchEnv(next);
        },
      };
    },
  );
}
