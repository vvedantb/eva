import { convexTest } from "convex-test";
import workflow from "@convex-dev/workflow/test";
import { afterEach, beforeEach, expect, test, vi } from "bun:test";
import {
  computerTunnelKeySchema,
  hashComputerToken,
  openFromComputer,
} from "@eva/shared/computerProtocol";
import { PREVIEW_ORIGIN_PATTERN } from "@eva/shared/previewOrigin";
import { api, internal } from "../convex/_generated/api";
import { openLastingHost } from "../convex/_computers/lastingHost";
import { encryptValue } from "../convex/encryption";
import schema from "../convex/schema";
import { modules } from "./_helpers/convexModules";
import { stubEnv, unstubAllEnvs } from "./_helpers/env";
import { spyGlobalFetch } from "./_helpers/spyGlobalFetch";

const OWNER = "clerk|computer-owner";
const TOKEN = "a".repeat(64);
const access = { apiToken: "cloudflare", domain: "example.dev" };

function fakeCloudflare() {
  const tunnels = new Map<string, string>();
  const records = new Map<string, { name: string; content: string }>();
  let made = 0;
  const answer = (status: number, body: object) => Response.json({ errors: [], ...body }, { status });
  const ok = (result: object | string) => answer(200, { success: true, result });
  const refuse = (status: number, code: number) =>
    answer(status, { success: false, errors: [{ code, message: "refused" }] });
  spyGlobalFetch(async (input, init) => {
    const { pathname, searchParams } = new URL(String(input));
    const path = pathname.replace("/client/v4", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const id = path.split("/")[4] ?? "";
    if (path === "/zones") return ok([{ id: "zone", account: { id: "account" } }]);
    if (path === "/accounts/account/cfd_tunnel") {
      const named = [...tunnels].filter(([, name]) => name === (body.name ?? searchParams.get("name")));
      if (method === "GET") return ok(named.map(([tunnel]) => ({ id: tunnel })));
      if (named.length > 0) return refuse(409, 1013);
      const tunnel = `tunnel-${(made += 1)}`;
      tunnels.set(tunnel, body.name);
      return ok({ id: tunnel });
    }
    if (path.endsWith("/token")) return ok(`key of ${id}`);
    if (path.endsWith("/configurations") || path.endsWith("/connections")) return ok({});
    if (path === "/zones/zone/dns_records") {
      if ([...records.values()].some(({ name }) => name === body.name)) return refuse(400, 81053);
      const record = `record-${(made += 1)}`;
      records.set(record, { name: body.name, content: body.content });
      return ok({ id: record });
    }
    if (method === "DELETE") {
      const held = path.startsWith("/zones/") ? records : tunnels;
      return held.delete(id) ? ok({ id }) : refuse(404, 1000);
    }
    throw new Error(`Not in the fake: ${method} ${path}`);
  });
  return { tunnels, records };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  stubEnv("ENCRYPTION_KEY", "f".repeat(64));
  stubEnv("CLOUDFLARE_API_TOKEN", access.apiToken);
  stubEnv("COMPUTER_PREVIEW_DOMAIN", access.domain);
});
afterEach(() => {
  vi.useRealTimers();
  unstubAllEnvs();
});

test("a port keeps its address, and Cloudflare holds nothing after the chat and the computer are gone", async () => {
  const cloudflare = fakeCloudflare();
  const t = convexTest(schema, modules);
  workflow.register(t);
  const sealedToken = await encryptValue(TOKEN);
  const computerId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { clerkId: OWNER });
    return await ctx.db.insert("computers", {
      userId,
      name: "Laptop",
      tokenHash: await hashComputerToken(TOKEN),
      sealedToken,
      createdAt: 0,
    });
  });
  const ctx = { runQuery: t.query, runMutation: t.mutation };
  const open = (sandboxName: string, port: number) =>
    openLastingHost(ctx, access, { computerId, sandboxName, port });

  const [preview, terminal, otherChat] = await Promise.all([
    open("eva-one", 3000),
    open("eva-one", 7681),
    open("eva-two", 3000),
  ]);
  expect(new Set([preview, terminal, otherChat]).size).toBe(3);
  expect(`https://${preview}`).toMatch(PREVIEW_ORIGIN_PATTERN);
  expect(cloudflare.tunnels.size).toBe(1);
  const [tunnelId] = cloudflare.tunnels.keys();
  expect([...cloudflare.records.values()].map(({ content }) => content)).toEqual(
    Array(3).fill(`${tunnelId}.cfargotunnel.com`),
  );

  expect(await open("eva-one", 3000)).toBe(preview);
  expect(cloudflare.records.size).toBe(3);

  const inbox = await t.query(api.computers.inbox, { token: TOKEN });
  if (inbox?.kind !== "linked" || !inbox.tunnel) throw new Error("The connector gets no tunnel");
  expect(await openFromComputer(TOKEN, inbox.tunnel, computerTunnelKeySchema)).toEqual({
    tunnelToken: `key of ${tunnelId}`,
  });

  await t.action(internal.computersNode.closeTunnel, { computerId, sandboxName: "eva-one" });
  expect([...cloudflare.records.values()].map(({ name }) => name)).toEqual([String(otherChat)]);
  expect(cloudflare.tunnels.size).toBe(1);

  await t.withIdentity({ subject: OWNER }).mutation(api.computers.remove, { computerId });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(cloudflare.records.size).toBe(0);
  expect(cloudflare.tunnels.size).toBe(0);
});
