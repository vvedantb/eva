import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import {
  extractFunctionSource,
  previewProxySource,
} from "./_helpers/previewProxySource";
import { previewSessionSecret } from "../convex/previewGrant";
import { convexTest } from "convex-test";
import { exportJWK, generateKeyPair } from "jose";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  jest,
  mock,
  spyOn,
  test,
} from "bun:test";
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

let providerCalls = 0;
const actualHelpers = { ...Helpers };
mock.module("../convex/_sandbox_runtime/helpers", () => ({
  ...actualHelpers,
  getSandboxHandle: async () => {
    providerCalls++;
    return {
      state: "running",
      previewUrl: async (port: number) => ({ url: SANDBOX_ORIGIN, port }),
    };
  },
}));

beforeAll(async () => {
  const { privateKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk = await exportJWK(privateKey);
  stubEnv("WEB_APP_URL", "https://eva.example");
  stubEnv("PREVIEW_GRANT_PRIVATE_KEY", JSON.stringify(jwk));
});
afterAll(unstubAllEnvs);
beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

async function fixture() {
  const t = convexTest(schema, modules);
  const { repoId, sessionId } = await t.run(async (ctx) => {
    const ann = await ctx.db.insert("users", {
      clerkId: "clerk|ann",
      email: "ann@a.example",
      firstName: "Ann",
    });
    const connector = await ctx.db.insert("users", {
      clerkId: "clerk|connector",
      email: "owner@a.example",
      firstName: "Owner",
    });
    const team = await ctx.db.insert("teams", {
      name: "A",
      createdBy: connector,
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
      connectedBy: connector,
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

test("verified repeat opens skip the provider, but stale or unavailable apps fall back", async () => {
  const { t, ann, sessionId, repoId } = await fixture();
  const iframe = {
    repoId,
    sandboxId: "sbx-own",
    port: 3000,
    checkReady: true,
    navigationSync: true,
  };
  const args = { kind: "session" as const, id: String(sessionId) };
  const key = Buffer.from(previewSessionSecret("sbx-own", 3000), "hex");
  const version = previewProxySource.match(
    /const SCRIPT_VERSION = "([^"]+)"/,
  )?.[1];
  let listening = true;
  let port = 13000;
  const net = {
    createConnection: () => {
      const socket = Object.assign(new EventEmitter(), {
        destroy() {},
        setTimeout() {},
      });
      queueMicrotask(() => socket.emit(listening ? "connect" : "error"));
      return socket;
    },
  };
  const run = new Function(
    "crypto",
    "net",
    "sessionKey",
    "targetPort",
    "SCRIPT_VERSION",
    extractFunctionSource("function checkWarmPreview(") +
      "\nreturn checkWarmPreview;",
  );
  const request = spyOn(globalThis, "fetch").mockImplementation(
    async (url, init) => {
      expect(String(url)).toBe(SANDBOX_ORIGIN + "/__eva_preview_proxy/health");
      const header = new Headers(init?.headers).get("x-eva-probe");
      const probe = run(crypto, net, key, port, version);
      return new Promise<Response>((resolve) => {
        let status = 200;
        const accepted = probe(header, {
          writeHead(code: number) {
            status = code;
          },
          end(body: string) {
            resolve(new Response(body, { status }));
          },
        });
        if (!accepted) resolve(new Response("unverified"));
      });
    },
  );
  try {
    providerCalls = 0;
    const warmOnly = { ...iframe, warmOnly: true };
    expect((await ann.action(api.sandbox.getPreviewUrl, warmOnly)).ready).toBe(
      false,
    );
    const connected = { ...args, warmOnly: true };
    expect((await ann.action(api.sandbox.openPreviewLink, connected)).ready).toBe(false);
    expect(providerCalls).toBe(0);
    await ann.action(api.sandbox.openPreviewLink, args);
    expect(providerCalls).toBe(1);
    const hit = await ann.action(api.sandbox.openPreviewLink, connected);
    expect(new URL(hit.url).searchParams.has("__eva_grant")).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    expect(providerCalls).toBe(1);
    const embedded = await ann.action(api.sandbox.getPreviewUrl, iframe);
    expect(embedded.ready).toBe(true);
    expect(new URL(embedded.url).origin).toBe(SANDBOX_ORIGIN);
    expect(providerCalls).toBe(1);
    expect((await ann.action(api.sandbox.getPreviewUrl, warmOnly)).ready).toBe(
      true,
    );
    listening = false;
    expect((await ann.action(api.sandbox.getPreviewUrl, warmOnly)).ready).toBe(
      false,
    );
    expect(providerCalls).toBe(1);
    await ann.action(api.sandbox.openPreviewLink, args);
    expect(providerCalls).toBe(2);
    listening = true;
    port = 9999;
    await ann.action(api.sandbox.openPreviewLink, args);
    expect(providerCalls).toBe(3);
    await t.run(async (ctx) => {
      const row = await ctx.db.query("previewOrigins").unique();
      if (!row) throw new Error("Missing origin");
      await ctx.db.patch(row._id, { expiresAt: 0 });
    });
    await ann.action(api.sandbox.openPreviewLink, args);
    expect(providerCalls).toBe(4);
    expect(request).toHaveBeenCalledTimes(6);
    await t.run(async (ctx) => {
      const membership = await ctx.db.query("teamMembers").unique();
      if (!membership) throw new Error("Missing member");
      await ctx.db.delete(membership._id);
    });
    await expect(
      ann.action(api.sandbox.openPreviewLink, args),
    ).rejects.toThrow();
    await expect(
      ann.action(api.sandbox.getPreviewUrl, iframe),
    ).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(6);
    expect(providerCalls).toBe(4);
  } finally {
    request.mockRestore();
  }
}, 30000);
