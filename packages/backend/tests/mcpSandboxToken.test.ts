import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { convexTest } from "convex-test";
import { base64url, SignJWT, UnsecuredJWT } from "jose";
import type { Id } from "../convex/_generated/dataModel";
import { authenticateMcpToken } from "../convex/mcp/authenticate";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { insertStandaloneSession } from "./_helpers/sessions";

const SECRET = "internal-test-secret-0123456789abcdef";
const OWNER = "user_owner";
const now = () => Math.floor(Date.now() / 1000);

beforeEach(() => {
  stubEnv("MCP_INTERNAL_SECRET", SECRET);
  stubEnv("CLERK_SECRET_KEY", "");
  stubEnv("CLERK_JWT_ISSUER_DOMAIN", "https://clerk.test");
  spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(unstubAllEnvs);

async function fixture() {
  const t = convexTest(schema, modules);
  const { repoId, sessionId } = await t.run(async ({ db }) => {
    const userId = await db.insert("users", { clerkId: OWNER });
    await db.insert("users", { clerkId: "user_stranger" });
    const repoId = await db.insert("githubRepos", {
      owner: "acme",
      name: "web",
      installationId: 1,
      connectedBy: userId,
    });
    const sessionId = await insertStandaloneSession(db, {
      repoId,
      userId,
      title: "s",
      status: "active",
    });
    await db.patch(sessionId, { sandboxId: "sbx", sandboxStartAttempt: 2 });
    return { repoId, sessionId };
  });
  let nodeHops = 0;
  const ctx: Parameters<typeof authenticateMcpToken>[0] = {
    runQuery: t.query,
    runAction: (...args: Parameters<typeof t.action>) => {
      nodeHops++;
      return t.action(...args);
    },
  };
  return {
    repoId,
    sessionId,
    nodeHops: () => nodeHops,
    authenticate: (token: string) => authenticateMcpToken(ctx, token),
    patchSession: (fields: object) =>
      t.run(({ db }) => db.patch(sessionId, fields)),
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

function claims(f: { repoId: Id<"githubRepos">; sessionId: Id<"sessions"> }) {
  return {
    sub: OWNER,
    iss: "eva",
    aud: "mcp-internal",
    session: { sandboxId: "sbx", attempt: 2 },
    repoId: String(f.repoId),
    entityId: String(f.sessionId),
    entityKind: "session",
    chatId: "chat_1",
    exp: now() + 3600,
  };
}

function sign(payload: object, secret = SECRET, header = { alg: "HS256" }) {
  return new SignJWT({ ...payload })
    .setProtectedHeader(header)
    .sign(new TextEncoder().encode(secret));
}

const part = (value: object) => base64url.encode(JSON.stringify(value));

test("a sandbox token is accepted with its scope, without a Node action", async () => {
  const f = await fixture();
  expect(await f.authenticate(await sign(claims(f)))).toEqual({
    clerkUserId: OWNER,
    scopedRepoId: f.repoId,
    entityId: f.sessionId,
    entityKind: "session",
    chatId: "chat_1",
  });
  const { session: _session, ...unbound } = claims(f);
  expect(await f.authenticate(await sign(unbound))).not.toBeNull();
  expect(f.nodeHops()).toBe(0);
});

test("a token the HTTP action cannot verify gets the full check in Node", async () => {
  const f = await fixture();
  expect(await f.authenticate(await sign(claims(f), "x".repeat(40)))).toBeNull();
  expect(f.nodeHops()).toBe(1);
});

const HOSTILE: Record<string, (f: Fixture) => string | Promise<string>> = {
  "another secret": (f) => sign(claims(f), "x".repeat(40)),
  "alg none": (f) => new UnsecuredJWT(claims(f)).encode(),
  "alg none that keeps a real signature": async (f) => {
    const [, payload, signature] = (await sign(claims(f))).split(".");
    return `${part({ alg: "none" })}.${payload}.${signature}`;
  },
  "alg swapped to RS256": async (f) => {
    const [, payload, signature] = (await sign(claims(f))).split(".");
    return `${part({ alg: "RS256" })}.${payload}.${signature}`;
  },
  "an unknown critical header": (f) =>
    sign(claims(f)).then((token) => {
      const [, payload, signature] = token.split(".");
      return `${part({ alg: "HS256", crit: ["x"], x: 1 })}.${payload}.${signature}`;
    }),
  "a payload changed after signing": async (f) => {
    const [header, , signature] = (await sign(claims(f))).split(".");
    return `${header}.${part({ ...claims(f), sub: "user_stranger" })}.${signature}`;
  },
  "no signature": async (f) =>
    `${(await sign(claims(f))).split(".").slice(0, 2).join(".")}.`,
  "two segments": async (f) =>
    (await sign(claims(f))).split(".").slice(0, 2).join("."),
  "an expiry one second ago": (f) => sign({ ...claims(f), exp: now() - 1 }),
  "a text expiry": (f) => sign({ ...claims(f), exp: "9999999999" }),
  "not valid yet": (f) => sign({ ...claims(f), nbf: now() + 60 }),
  "another issuer": (f) => sign({ ...claims(f), iss: "evil" }),
  "another audience": (f) => sign({ ...claims(f), aud: "mcp-oauth" }),
  "an audience list": (f) => sign({ ...claims(f), aud: ["mcp-internal"] }),
  "no repo": (f) => sign({ ...claims(f), repoId: undefined }),
  "no subject": (f) => sign({ ...claims(f), sub: undefined }),
  "a session but no entity": (f) => sign({ ...claims(f), entityId: undefined }),
  "a session but no entity kind": (f) =>
    sign({ ...claims(f), entityKind: undefined }),
  "an older sandbox attempt": (f) =>
    sign({ ...claims(f), session: { sandboxId: "sbx", attempt: 1 } }),
  "another sandbox": (f) =>
    sign({ ...claims(f), session: { sandboxId: "other", attempt: 2 } }),
  "a user who cannot use the session": (f) =>
    sign({ ...claims(f), sub: "user_stranger" }),
};

test.each(Object.keys(HOSTILE))("refuses %s", async (name) => {
  const f = await fixture();
  expect(await f.authenticate((await HOSTILE[name]?.(f)) ?? "")).toBeNull();
});

test("refuses every sandbox token when the secret is not set", async () => {
  const f = await fixture();
  const token = await sign(claims(f));
  stubEnv("MCP_INTERNAL_SECRET", "");
  expect(await f.authenticate(token)).toBeNull();
});

test("a token stops working on the next request after its session ends", async () => {
  const f = await fixture();
  const token = await sign(claims(f));
  expect(await f.authenticate(token)).not.toBeNull();
  await f.patchSession({ status: "closed" });
  expect(await f.authenticate(token)).toBeNull();
  await f.patchSession({ status: "active", archive: { archivedAt: Date.now() } });
  expect(await f.authenticate(token)).toBeNull();
});
