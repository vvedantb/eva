import { convexTest } from "convex-test";
import { internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { expect, test } from "bun:test";
import {
  needsRefresh,
  parseLogin,
  renew,
} from "../convex/_envVars/codexRefresh";

const now = Date.now();
const login = {
  auth_mode: "chatgpt",
  last_refresh: new Date(now).toISOString(),
  tokens: {
    account_id: "example",
    access_token: "valid",
    refresh_token: "initial",
    id_token: "id",
  },
};

test("refresh before expiry or after a week, leaving API keys alone", () => {
  expect(
    parseLogin(JSON.stringify({ OPENAI_API_KEY: "example" })),
  ).toBeUndefined();
  expect(needsRefresh(login, now)).toBe(false);
  expect(needsRefresh(login, now + 7 * 86400000)).toBe(true);
  const payload = Buffer.from(
    JSON.stringify({ exp: now / 1000 + 120 }),
  ).toString("base64url");
  expect(
    needsRefresh(
      {
        ...login,
        tokens: { ...login.tokens, access_token: "test." + payload + ".test" },
      },
      now,
    ),
  ).toBe(true);
});

test("refresh preserves account metadata and accepts token rotation", async () => {
  const updated = await renew(login, async (url, init) => {
    expect(url).toBe("https://auth.openai.com/oauth/token");
    expect(init.redirect).toBe("error");
    expect(JSON.parse(String(init.body)).refresh_token).toBe("initial");
    return Response.json({ access_token: "new", refresh_token: "rotated" });
  });
  expect(updated.tokens).toEqual({
    ...login.tokens,
    access_token: "new",
    refresh_token: "rotated",
  });
  const again = await renew(updated, async () =>
    Response.json({ access_token: "newer" }),
  );
  expect(again.tokens.refresh_token).toBe("rotated");
});

test("rejected logins ask for sign-in without reflecting provider response", async () => {
  await expect(
    renew(login, async () => new Response("sensitive", { status: 401 })),
  ).rejects.toThrow("Sign in again");
});
test("a late refresh cannot overwrite a newer login or change unrelated settings", async () => {
  const t = convexTest(schema, {
    "../convex/_generated/server.ts": () =>
      import("../convex/_generated/server"),
    "../convex/codexCredentials.ts": () => import("../convex/codexCredentials"),
  });
  const key = "CODEX_AUTH_JSON_BASE64";
  const { id, repoId, ownerUserId } = await t.run(async (ctx) => {
    const ownerUserId = await ctx.db.insert("users", {});
    const repoId = await ctx.db.insert("githubRepos", {
      owner: "example",
      name: "repo",
      installationId: 1,
      githubId: 1,
      connectedBy: ownerUserId,
    });
    const id = await ctx.db.insert("repoEnvVars", {
      repoId,
      updatedAt: 1,
      vars: [
        { key, value: "old" },
        { key: "OTHER", value: "unchanged" },
      ],
    });
    return { id, repoId, ownerUserId };
  });
  expect(
    await t.query(internal.codexCredentials.read, { repoId, ownerUserId }),
  ).toEqual({ id, key, value: "old" });
  expect(
    await t.mutation(internal.codexCredentials.rotate, {
      id,
      key,
      previous: "old",
      next: "new",
    }),
  ).toBe(true);
  expect(
    await t.mutation(internal.codexCredentials.rotate, {
      id,
      key,
      previous: "old",
      next: "stale",
    }),
  ).toBe(false);
  expect(await t.run(async (ctx) => (await ctx.db.get(id))?.vars)).toEqual([
    { key, value: "new" },
    { key: "OTHER", value: "unchanged" },
  ]);
});
