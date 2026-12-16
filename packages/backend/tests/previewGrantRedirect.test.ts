import { convexTest } from "convex-test";
import { exportJWK, generateKeyPair } from "jose";
import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import * as Helpers from "../convex/_sandbox_runtime/helpers";
import * as ProxyRuntime from "../convex/_sandbox_runtime/previewProxy";
import { modules } from "./_helpers/convexModules";
import { insertStandaloneSession } from "../convex/_sessions/sessionTask";

const SANDBOX_ORIGIN = "https://sb-own-3000.vercel.run";

const actualProxy = { ...ProxyRuntime };
mock.module("../convex/_sandbox_runtime/previewProxy", () => ({
  ...actualProxy,
  ensurePreviewNavigationProxy: async () => 3000,
}));

const actualHelpers = { ...Helpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...actualHelpers,
  getSandboxHandle: async () => ({
    state: "running",
    previewUrl: async (port: number) => ({ url: SANDBOX_ORIGIN, port }),
  }),
}));

beforeAll(async () => {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk = await exportJWK(privateKey);
  stubEnv("WEB_APP_URL", "https://eva.example");
  stubEnv("PREVIEW_GRANT_PRIVATE_KEY", JSON.stringify(jwk));
});
afterAll(unstubAllEnvs);

async function fixture() {
  const t = convexTest(schema, modules);
  const { repoId, sessionId } = await t.run(async (ctx) => {
    const ann = await ctx.db.insert("users", {
      clerkId: "clerk|ann",
      email: "ann@a.example",
      firstName: "Ann",
    });
    const team = await ctx.db.insert("teams", {
      name: "A",
      createdBy: ann,
      createdAt: 0,
    });
    await ctx.db.insert("teamMembers", {
      teamId: team,
      userId: ann,
      role: "owner",
      joinedAt: 0,
    });
    const repo = await ctx.db.insert("githubRepos", {
      owner: "a",
      name: "app",
      installationId: 1,
      connectedBy: ann,
      teamId: team,
    });
    const sessionId = await insertStandaloneSession(ctx.db, {
      repoId: repo,
      userId: ann,
      title: "Preview",
      status: "active",
      numId: 1,
      sandboxId: "sbx-own",
    });
    return { repoId: repo, sessionId };
  });
  return {
    t,
    sessionId,
    ann: t.withIdentity({ subject: "clerk|ann" }),
    repoId,
  };
}

test("the grant goes only to the sandbox's own preview origin", async () => {
  const { ann, repoId } = await fixture();
  const urls = await Promise.all(
    [
      "https://attacker.vercel.run/steal?x=1#h",
      "//attacker.vercel.run/steal?x=1#h",
      "/steal?x=1#h",
    ].map((path) =>
      ann.action(api.previewGrant.mintPreviewGrant, {
        sandboxId: "sbx-own",
        port: 3000,
        repoId: String(repoId),
        path,
      }),
    ),
  );
  for (const raw of urls) {
    const url = new URL(raw);
    expect(url.origin).toBe(SANDBOX_ORIGIN);
    expect(url.pathname).toBe("/steal");
    expect(url.searchParams.get("x")).toBe("1");
    expect(url.searchParams.get("__eva_grant")).toMatch(
      /^[\w-]+\.[\w-]+\.[\w-]+$/,
    );
    expect(url.hash).toBe("#h");
  }
}, 30_000);

test("a warm shared link resolves its own sandbox and requires access", async () => {
  const { t, ann, sessionId } = await fixture();
  const args = { kind: "session" as const, id: String(sessionId) };
  await expect(t.action(api.sandbox.openPreviewLink, args)).rejects.toThrow();
  await expect(
    t
      .withIdentity({ subject: "clerk|other" })
      .action(api.sandbox.openPreviewLink, args),
  ).rejects.toThrow();
  const preview = await ann.action(api.sandbox.openPreviewLink, args);
  expect(preview.ready).toBe(true);
  expect(new URL(preview.url).origin).toBe(SANDBOX_ORIGIN);
  expect(new URL(preview.url).searchParams.has("__eva_grant")).toBe(true);
}, 30000);
